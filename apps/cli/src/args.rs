use zvs_contract::{ConversationId, CreateMcpServerInput};

use crate::copy;
use crate::mcp_add;
use crate::version;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Args {
    Run { resume: Option<ConversationId> },
    McpAdd(Box<CreateMcpServerInput>),
    McpHelp,
    Version,
    Help,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ArgsError {
    Unknown(String),
    MissingResume,
    InvalidResume(String),
    Mcp(&'static str),
    McpUnknown(String),
}

pub fn usage() -> String {
    format!(
        "{}\n\n{}:\n  aistudio\n  aistudio --resume <id>\n  aistudio mcp add ...           {}\n  aistudio --version\n  aistudio --help\n\n{}",
        version::version_line(),
        copy::USAGE_COMMANDS,
        copy::USAGE_MCP_SHORT,
        copy::USAGE_MCP_MORE
    )
}

pub fn mcp_usage() -> String {
    format!(
        "{}\n\n{}:\n  aistudio mcp add [-e КЛЮЧ=значение]... [-H \"Имя: значение\"]... <имя> <адрес | команда [аргументы]...>\n  aistudio mcp --help\n\n{}",
        version::version_line(),
        copy::USAGE_COMMANDS,
        copy::USAGE_MCP
    )
}

fn fail(error: &ArgsError) -> String {
    match error {
        ArgsError::Unknown(argument) => format!("{}: {argument}", copy::USAGE_UNKNOWN),
        ArgsError::MissingResume => copy::USAGE_RESUME_MISSING.to_owned(),
        ArgsError::InvalidResume(value) => format!("{}: {value}", copy::USAGE_RESUME_INVALID),
        ArgsError::Mcp(message) => (*message).to_owned(),
        ArgsError::McpUnknown(argument) => format!("{}: {argument}", copy::USAGE_UNKNOWN),
    }
}

pub fn report(error: &ArgsError) -> String {
    let help = match error {
        ArgsError::Mcp(_) | ArgsError::McpUnknown(_) => mcp_usage(),
        _ => usage(),
    };
    format!("{}\n\n{help}", fail(error))
}

pub fn parse<I>(arguments: I) -> Result<Args, ArgsError>
where
    I: IntoIterator<Item = String>,
{
    parse_with_alias(arguments, |_| None)
}

pub(crate) fn parse_with_alias<I>(
    arguments: I,
    alias: impl Fn(&str) -> Option<ConversationId>,
) -> Result<Args, ArgsError>
where
    I: IntoIterator<Item = String>,
{
    let resolve = |value: &str| ConversationId::parse(value).or_else(|| alias(value));
    let mut resume = None;
    let mut arguments = arguments.into_iter();
    while let Some(argument) = arguments.next() {
        match argument.as_str() {
            "--version" | "-V" => return Ok(Args::Version),
            "--help" | "-h" => return Ok(Args::Help),
            "mcp" => {
                return match arguments.next().as_deref() {
                    Some("add") => {
                        let rest: Vec<String> = arguments.collect();
                        if rest.iter().any(|word| word == "--help" || word == "-h")
                            && rest.len() == 1
                        {
                            return Ok(Args::McpHelp);
                        }
                        mcp_add::parse(rest)
                            .map(|input| Args::McpAdd(Box::new(input)))
                            .map_err(ArgsError::Mcp)
                    }
                    None | Some("--help" | "-h" | "help") => Ok(Args::McpHelp),
                    Some(other) => Err(ArgsError::McpUnknown(other.to_owned())),
                };
            }
            "--resume" => {
                let Some(value) = arguments.next() else {
                    return Err(ArgsError::MissingResume);
                };
                if value.starts_with('-') {
                    return Err(ArgsError::MissingResume);
                }
                let Some(id) = resolve(&value) else {
                    return Err(ArgsError::InvalidResume(value));
                };
                resume = Some(id);
            }
            other if let Some(value) = other.strip_prefix("--resume=") => {
                let Some(id) = resolve(value) else {
                    return Err(ArgsError::InvalidResume(value.to_owned()));
                };
                resume = Some(id);
            }
            other => return Err(ArgsError::Unknown(other.to_owned())),
        }
    }
    Ok(Args::Run { resume })
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "0199aa11-2222-7111-8111-000000000001";

    fn parse(arguments: &[&str]) -> Result<Args, ArgsError> {
        super::parse(arguments.iter().map(|argument| (*argument).to_owned()))
    }

    #[test]
    fn no_arguments_run_a_fresh_session() {
        assert_eq!(parse(&[]), Ok(Args::Run { resume: None }));
    }

    #[test]
    fn resume_accepts_a_value_after_the_flag_or_after_an_equals_sign() {
        let id = ConversationId::parse(ID);
        assert_eq!(parse(&["--resume", ID]), Ok(Args::Run { resume: id }));
        assert_eq!(
            parse(&[&format!("--resume={ID}")]),
            Ok(Args::Run { resume: id })
        );
    }

    #[test]
    fn known_aliases_still_validate_the_remaining_arguments() {
        let parse = |args: &[&str]| {
            super::parse_with_alias(args.iter().map(ToString::to_string), |value| {
                (value == "report")
                    .then(|| ConversationId::parse(ID))
                    .flatten()
            })
        };
        assert_eq!(
            parse(&["--resume", "report"]),
            Ok(Args::Run {
                resume: ConversationId::parse(ID)
            })
        );
        assert_eq!(
            parse(&["--resume=report", "--bad"]),
            Err(ArgsError::Unknown("--bad".to_owned()))
        );
    }

    #[test]
    fn resume_requires_a_valid_conversation_id() {
        assert_eq!(parse(&["--resume"]), Err(ArgsError::MissingResume));
        assert_eq!(
            parse(&["--resume", "--version"]),
            Err(ArgsError::MissingResume)
        );
        assert_eq!(
            parse(&["--resume", "nope"]),
            Err(ArgsError::InvalidResume("nope".to_owned()))
        );
    }

    #[test]
    fn version_help_and_unknown_flags() {
        assert_eq!(parse(&["--version"]), Ok(Args::Version));
        assert_eq!(parse(&["-V"]), Ok(Args::Version));
        assert_eq!(parse(&["--help"]), Ok(Args::Help));
        assert_eq!(parse(&["-h"]), Ok(Args::Help));
        assert_eq!(
            parse(&["--wat"]),
            Err(ArgsError::Unknown("--wat".to_owned()))
        );
    }

    #[test]
    fn desktop_link_is_no_longer_a_command() {
        assert_eq!(
            parse(&["desktop", "link"]),
            Err(ArgsError::Unknown("desktop".to_owned()))
        );
    }

    #[test]
    fn mcp_add_takes_the_rest_of_the_line_verbatim() {
        let Ok(Args::McpAdd(input)) = parse(&[
            "mcp",
            "add",
            "-e",
            "ROOT=D:\\work",
            "files",
            "npx",
            "-y",
            "server",
            "--flag",
        ]) else {
            panic!("parses");
        };
        assert_eq!(input.name, "files");
        assert_eq!(input.command, Some(Some("npx".to_owned())));
        assert_eq!(input.args.expect("args"), ["-y", "server", "--flag"]);
        assert_eq!(
            parse(&["mcp", "add", "docs"]),
            Err(ArgsError::Mcp(copy::MCP_ADD_USAGE))
        );
        assert_eq!(parse(&["mcp"]), Ok(Args::McpHelp));
        assert_eq!(parse(&["mcp", "--help"]), Ok(Args::McpHelp));
        assert_eq!(parse(&["mcp", "add", "--help"]), Ok(Args::McpHelp));
        assert_eq!(
            parse(&["mcp", "drop"]),
            Err(ArgsError::McpUnknown("drop".to_owned()))
        );
    }

    #[test]
    fn the_general_help_points_to_the_mcp_help_which_holds_the_details() {
        assert!(usage().contains("aistudio mcp --help"));
        assert!(!usage().contains("--header"));
        assert!(mcp_usage().contains("--header"));
        assert!(report(&ArgsError::Mcp(copy::MCP_ADD_USAGE)).contains("--header"));
    }

    #[test]
    fn errors_come_with_the_usage_text() {
        let message = report(&ArgsError::MissingResume);
        assert!(message.contains("--resume"));
        assert!(message.contains("aistudio"));
    }
}
