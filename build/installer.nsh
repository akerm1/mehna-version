# Suppress electron-builder's "Vollar POS cannot be closed" prompt. The app
# itself closes gracefully when it sees this installer (watchForInstaller).
# This is only a fallback: ask the app to close, then let NSIS continue.
!macro customCheckAppRunning
  nsExec::Exec 'taskkill /im "${APP_EXECUTABLE_FILENAME}"'
  Sleep 3000
!macroend
