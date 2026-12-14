#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Caller {
    Studio,
    BrowserUi,
    Panel,
}

impl Caller {
    pub const fn label(self) -> &'static str {
        match self {
            Self::Studio => "studio",
            Self::BrowserUi => "browser-ui",
            Self::Panel => "panel",
        }
    }
}
