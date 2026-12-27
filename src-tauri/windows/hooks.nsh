; NoSidian installer hooks.
; Uninstalling removes the app's settings (language, onboarding progress,
; appearance) and the webview cache, so a fresh install starts with the setup
; wizard again. Vaults live in folders the user chose (Documents by default)
; and are never touched. Updates (/UPDATE) keep everything.
!macro NSIS_HOOK_POSTINSTALL
  ; Offer NoSidian under "Open with" for Markdown files. The app that opens
  ; them now stays the default.
  WriteRegStr HKCU "Software\Classes\NoSidian.md" "" "Markdown note"
  WriteRegStr HKCU "Software\Classes\NoSidian.md\DefaultIcon" "" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr HKCU "Software\Classes\NoSidian.md\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\.md\OpenWithProgids" "NoSidian.md" ""
  WriteRegStr HKCU "Software\Classes\.markdown\OpenWithProgids" "NoSidian.md" ""
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    DeleteRegKey HKCU "Software\Classes\NoSidian.md"
    DeleteRegValue HKCU "Software\Classes\.md\OpenWithProgids" "NoSidian.md"
    DeleteRegValue HKCU "Software\Classes\.markdown\OpenWithProgids" "NoSidian.md"
  ${EndIf}
  ${If} $UpdateMode <> 1
    RmDir /r "$APPDATA\${BUNDLEID}"
    RmDir /r "$LOCALAPPDATA\${BUNDLEID}"
  ${EndIf}
!macroend
