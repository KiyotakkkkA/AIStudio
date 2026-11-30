use super::*;
use crate::drivers::ai::identity::AccountIdentity;
use crate::drivers::ai::openai::{auth_error, authorize, credentials, failure};
use crate::drivers::ai::transport::{AccountToken, SecretResolver, SharedSecretResolver};
use zvs_openai::Credentials;

impl AccountService {
    pub(crate) fn adopt_shared_openai(&self) -> Result<Vec<AccountDto>, AppError> {
        let Some(shared) = &self.inner.shared_credentials else {
            return Ok(Vec::new());
        };
        let mut adopted = Vec::new();
        for reference in shared.list()? {
            let Some(identity) = reference.account_id.as_deref() else {
                continue;
            };
            if reference.provider != AccountFamily::Openai.as_str() {
                continue;
            }
            let id = reference.id.to_string();
            let Ok(secret) = shared.resolve(&id) else {
                continue;
            };
            let Ok(saved) = serde_json::from_str::<Credentials>(secret.expose()) else {
                continue;
            };
            if saved.identity_key() != identity || !saved.allows_inference() {
                continue;
            }
            let row = self.inner.database.transaction(|transaction| {
                let repositories = Repositories::new(transaction);
                if repositories
                    .accounts
                    .find_by_adapter_and_external_id(AccountFamily::Openai, identity)?
                    .is_some()
                {
                    return Ok(None);
                }
                self.inner.secrets.ensure_reference_in(
                    &repositories,
                    &id,
                    SecretCreateInput::new(
                        ACCOUNT_TOKEN_SECRET_TYPE,
                        format!("OpenAI · {id}"),
                        SecretScope::Personal,
                    ),
                )?;
                let now = self.inner.clock.now();
                let row = repositories.accounts.create(&AccountDraft {
                    token_secret_id: Some(id.clone()),
                    token_expires_at: Some(saved.expires_at),
                    display_name: reference.display_name.clone(),
                    email_masked: mask_email(saved.email.as_deref()),
                    last_checked_at: Some(now),
                    ..AccountDraft::new(AccountFamily::Openai, "oauth:openai", identity, now)
                })?;
                Ok(Some(row))
            })?;
            if let Some(row) = row {
                adopted.push(self.inner.dto(&row)?);
            }
        }
        Ok(adopted)
    }
}

impl Inner {
    pub(super) fn openai_secrets(&self) -> SharedSecretResolver {
        self.shared_credentials.as_ref().map_or_else(
            || self.secrets.clone() as SharedSecretResolver,
            |shared| shared.clone() as SharedSecretResolver,
        )
    }

    pub(super) async fn link_openai(
        &self,
        account_id: Option<&str>,
        cancel: &CancellationToken,
    ) -> Result<AccountLinkResult, AppError> {
        let saved = account_id
            .map(|id| {
                let row = self.require(id)?;
                if row.family() != Some(AccountFamily::Openai) {
                    return Err(auth_error());
                }
                let secret = self
                    .openai_secrets()
                    .resolve(row.token_secret_id.as_deref().ok_or_else(auth_error)?)?;
                serde_json::from_str::<Credentials>(secret.expose()).map_err(|_| auth_error())
            })
            .transpose()?;
        let host_id = self.database.transaction(|transaction| {
            let settings = Repositories::new(transaction).settings;
            if let Some(saved) = settings.get("internal.openai.host-id")? {
                return serde_json::from_str::<String>(&saved.value)
                    .map_err(|_| DataError::from(failure()));
            }
            let id = format!("urn:uuid:{}", uuid::Uuid::new_v4());
            settings.set(
                "internal.openai.host-id",
                &json!(id).to_string(),
                self.clock.now(),
            )?;
            Ok(id)
        })?;
        let stream = self.events.open_stream()?;
        stream.emit(step([
            ("domain", json!("accounts")),
            ("adapter", json!("openai")),
            ("phase", json!("waiting-for-sign-in")),
        ]));
        let result = tokio::select! {
            () = cancel.cancelled() => Ok(AccountLinkResult::Cancelled { detail: NO_SIGN_IN.to_owned() }),
            _ = sleep(self.timeout) => Ok(AccountLinkResult::Timeout { detail: NO_SIGN_IN.to_owned() }),
            result = authorize(self.browser.as_ref(), &host_id, saved.as_ref(), cancel) => {
                match result {
                    Ok(saved) if !cancel.is_cancelled() => self.save_openai(saved),
                    Ok(_) => Err(operation_cancelled()),
                    Err(error) if error.code == AppErrorCode::RunCancelled => Ok(AccountLinkResult::Cancelled { detail: NO_SIGN_IN.to_owned() }),
                    Err(error) => Err(error),
                }
            }
        };
        match &result {
            Ok(linked) => {
                stream.emit(step([
                    ("domain", json!("accounts")),
                    ("adapter", json!("openai")),
                    ("phase", json!("done")),
                    ("result", json!(linked)),
                ]));
                stream.end(if matches!(linked, AccountLinkResult::Linked { .. }) {
                    ok_outcome()
                } else {
                    RunOutcomeDto {
                        status: RunOutcomeStatus::Cancelled,
                        code: None,
                        message: None,
                    }
                });
            }
            Err(_) => stream.end(RunOutcomeDto {
                status: RunOutcomeStatus::Failed,
                code: None,
                message: Some(LINKING_FAILED.to_owned()),
            }),
        }
        result
    }

    pub(super) fn save_openai(&self, saved: Credentials) -> Result<AccountLinkResult, AppError> {
        let permitted = saved.allows_inference();
        let suffix = saved
            .client_id
            .chars()
            .rev()
            .take(6)
            .collect::<String>()
            .chars()
            .rev()
            .collect::<String>();
        let title = saved
            .name
            .as_deref()
            .unwrap_or("OpenAI")
            .chars()
            .take(40)
            .collect::<String>();
        let name = format!("{title} · {suffix}");
        let result = self.save(
            AccountFamily::Openai,
            ProbeResult {
                identity: AccountIdentity {
                    external_id: saved.identity_key(),
                    email_masked: saved.email.clone(),
                    display_name: Some(name),
                    avatar_url: None,
                    expires_at: Some(saved.expires_at),
                },
                credential: Some(AccountToken::bearer(
                    serde_json::to_string(&saved).map_err(|_| failure())?,
                )),
            },
        )?;
        if !permitted && let AccountLinkResult::Linked { account, .. } = &result {
            self.set_status(
                &account.id.to_string(),
                AccountStatus::NeedsRelink,
                "Разрешите использование подписки в настройках ChatGPT",
            )?;
            return Ok(AccountLinkResult::Linked {
                account: self.dto(&self.require(&account.id.to_string())?)?,
                replaced_previous_identity: false,
                detail: None,
            });
        }
        Ok(result)
    }

    pub(super) async fn refresh_openai(
        &self,
        row: AccountRow,
        cancel: &CancellationToken,
    ) -> Result<AccountDto, AppError> {
        let secret_id = row.token_secret_id.as_deref().ok_or_else(auth_error)?;
        match credentials(self.openai_secrets(), secret_id, cancel).await {
            Ok(saved) => {
                if cancel.is_cancelled() {
                    return Err(operation_cancelled());
                }
                if saved.identity_key() != row.external_id {
                    return Err(auth_error());
                }
                let now = self.clock.now();
                let permitted = saved.allows_inference();
                let status = if permitted {
                    AccountStatus::Linked
                } else {
                    AccountStatus::NeedsRelink
                };
                let updated = self.database.transaction(|transaction| {
                    Ok(Repositories::new(transaction).accounts.update(
                        &row.id,
                        &AccountPatch {
                            token_expires_at: Some(Some(saved.expires_at)),
                            status: Some(status),
                            status_detail: Some((!permitted).then(|| {
                                "Разрешите использование подписки в настройках ChatGPT".to_owned()
                            })),
                            last_checked_at: Some(Some(now)),
                            updated_at: Some(now),
                            ..AccountPatch::default()
                        },
                        now,
                    )?)
                })?;
                self.dto(&updated.ok_or_else(auth_error)?)
            }
            Err(error) => {
                if is_session_expired(&error) {
                    self.set_status(&row.id, AccountStatus::NeedsRelink, SESSION_EXPIRED_DETAIL)?;
                }
                Err(error)
            }
        }
    }
}
