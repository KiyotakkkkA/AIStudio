use super::manifest::{VERSION, parse_manifest};

pub struct BundledFile {
    pub path: &'static str,
    pub content: &'static str,
}

pub struct BundledSkill {
    pub key: &'static str,
    pub manifest: &'static str,
    pub files: &'static [BundledFile],
}

impl BundledSkill {
    pub fn version(&self) -> Option<String> {
        parse_manifest(self.manifest)
            .ok()
            .and_then(|manifest| manifest.meta(VERSION).map(str::to_owned))
    }
}

pub fn version_order(value: &str) -> Option<[u64; 3]> {
    let core = value.trim().trim_start_matches('v');
    let core = core.split(['-', '+']).next().unwrap_or_default();
    let mut order = [0; 3];
    let mut parts = core.split('.');
    for slot in &mut order {
        match parts.next() {
            Some(part) => *slot = part.parse().ok()?,
            None => break,
        }
    }
    if parts.next().is_some() || core.is_empty() {
        return None;
    }
    Some(order)
}

pub fn is_newer(candidate: &str, installed: Option<&str>) -> bool {
    let Some(candidate) = version_order(candidate) else {
        return false;
    };
    candidate > installed.and_then(version_order).unwrap_or_default()
}

macro_rules! bundled_file {
    ($skill:literal, $path:literal) => {
        BundledFile {
            path: $path,
            content: include_str!(concat!("../../skills/", $skill, "/", $path)),
        }
    };
}

macro_rules! bundled_skill {
    ($skill:literal, [$($path:literal),* $(,)?]) => {
        BundledSkill {
            key: $skill,
            manifest: include_str!(concat!("../../skills/", $skill, "/SKILL.md")),
            files: &[$(bundled_file!($skill, $path)),*],
        }
    };
}

pub const BUNDLED_SKILLS: &[BundledSkill] = &[
    bundled_skill!(
        "ai-studio-helper",
        [
            "references/pages/browser.md",
            "references/pages/changelog.md",
            "references/pages/chat-panels.md",
            "references/pages/chat.md",
            "references/pages/connections.md",
            "references/pages/downloads.md",
            "references/pages/gallery.md",
            "references/pages/navigation.md",
            "references/pages/plugins.md",
            "references/pages/profile.md",
            "references/pages/providers.md",
            "references/pages/runs.md",
            "references/pages/secrets.md",
            "references/pages/settings.md",
            "references/pages/settings/about.md",
            "references/pages/settings/appearance.md",
            "references/pages/settings/browser.md",
            "references/pages/settings/components.md",
            "references/pages/settings/data.md",
            "references/pages/settings/device.md",
            "references/pages/settings/diagnostics.md",
            "references/pages/settings/general.md",
            "references/pages/settings/memory.md",
            "references/pages/settings/notifications.md",
            "references/pages/settings/profile.md",
            "references/pages/settings/voice.md",
            "references/pages/skills.md",
            "references/pages/standalone-browser.md",
            "references/pages/tasks.md",
            "references/pages/tools.md",
            "references/pages/vector-search.md",
            "references/pages/vector-stores.md",
            "references/pages/workshop.md",
            "references/usecases/account-provider.md",
            "references/usecases/api-provider.md",
            "references/usecases/attachments.md",
            "references/usecases/backup.md",
            "references/usecases/browser-control.md",
            "references/usecases/dashboard.md",
            "references/usecases/desktop-control.md",
            "references/usecases/disk-space.md",
            "references/usecases/document-chat.md",
            "references/usecases/embedding-provider.md",
            "references/usecases/first-chat.md",
            "references/usecases/goal.md",
            "references/usecases/local-server.md",
            "references/usecases/long-chat.md",
            "references/usecases/mail.md",
            "references/usecases/mcp-http.md",
            "references/usecases/mcp-local.md",
            "references/usecases/pdf.md",
            "references/usecases/personalization.md",
            "references/usecases/provider-diagnosis.md",
            "references/usecases/relink-account.md",
            "references/usecases/repository-plugin.md",
            "references/usecases/rotate-secret.md",
            "references/usecases/search-quality.md",
            "references/usecases/skill-library.md",
            "references/usecases/stalled-task.md",
            "references/usecases/telegram.md",
            "references/usecases/terminal.md",
            "references/usecases/tool-access.md",
            "references/usecases/workspace.md",
        ]
    ),
    bundled_skill!("browser-use", []),
    bundled_skill!(
        "chat-ui",
        [
            "assets/brief.example.json",
            "assets/calculator.example.json",
            "assets/compare.example.json",
            "assets/flow.example.json",
            "assets/questionnaire.example.json",
            "assets/split.example.json",
            "assets/trend.example.json",
        ]
    ),
    bundled_skill!(
        "computer-use",
        [
            "scripts/_icons.py",
            "scripts/_uia.py",
            "scripts/_win.py",
            "scripts/computer_server.py",
        ]
    ),
    bundled_skill!(
        "pdf",
        [
            "references/forms.md",
            "references/reference.md",
            "scripts/convert_to_pdf.py",
            "scripts/create_pdf.py",
            "scripts/extract_tables.py",
            "scripts/extract_text.py",
            "scripts/fill_form.py",
            "scripts/find_text.py",
            "scripts/form_fields.py",
            "scripts/merge.py",
            "scripts/pdf_info.py",
            "scripts/protect.py",
            "scripts/rotate.py",
            "scripts/select_pages.py",
            "scripts/split.py",
            "scripts/watermark.py",
        ]
    ),
    bundled_skill!(
        "docx",
        [
            "references/ooxml.md",
            "references/reference.md",
            "scripts/_blocks.py",
            "scripts/docx_info.py",
            "scripts/docx_to_markdown.py",
            "scripts/extract_blocks.py",
            "scripts/inspect_blocks.py",
            "scripts/markdown_to_docx.py",
            "scripts/ooxml.py",
            "scripts/replace_text.py",
        ]
    ),
    bundled_skill!(
        "xlsx",
        [
            "references/reference.md",
            "references/spec.md",
            "scripts/check_formulas.py",
            "scripts/read_sheet.py",
            "scripts/write_workbook.py",
            "scripts/xlsx_info.py",
        ]
    ),
    bundled_skill!(
        "skill-creator",
        [
            "assets/SKILL.template.md",
            "references/anatomy.md",
            "references/checklist.md",
            "references/interview.md",
            "references/writing.md",
            "scripts/check_skill.py",
        ]
    ),
    bundled_skill!(
        "dashboard",
        [
            "assets/spec.example.json",
            "assets/template.html",
            "assets/zvs-dash.css",
            "assets/zvs-dash.js",
            "references/aggregation.md",
            "references/components.md",
            "references/exploration.md",
            "references/layout.md",
            "references/refresh.md",
            "references/sources/apis.md",
            "references/sources/databases.md",
            "references/sources/documents.md",
            "references/sources/files.md",
            "references/sources/knowledge.md",
            "references/sources/logs.md",
            "references/spec.md",
            "scripts/_live.py",
            "scripts/_sources.py",
            "scripts/build_dashboard.py",
            "scripts/check_dashboard.py",
            "scripts/profile_data.py",
            "scripts/query_data.py",
        ]
    ),
];
