; Tauri runs makensis in its generated NSIS directory. Compile only for EXE bundles.
!system 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${__FILEDIR__}\prepare-progress.ps1"' = 0
!addplugindir /x86-unicode "${__FILEDIR__}\..\target\nsis-progress"

; The MUI callbacks run on the window thread. Section hooks run on the worker.
!define MUI_CUSTOMFUNCTION_GUIINIT LazyProgressInit
!define MUI_CUSTOMFUNCTION_UNGUIINIT un.LazyProgressInit
!define MUI_PAGE_CUSTOMFUNCTION_SHOW LazyWelcome
Function LazyProgressInit
  LazyProgress::Init /NOUNLOAD "$(MUI_TEXT_INSTALLING_TITLE)" "$(MUI_TEXT_FINISH_TITLE)"
FunctionEnd
Function un.LazyProgressInit
  LazyProgress::Init /NOUNLOAD "$(MUI_UNTEXT_UNINSTALLING_TITLE)" "$(MUI_UNTEXT_FINISH_TITLE)"
FunctionEnd
Function LazyWelcome
  Push $0
  FindWindow $0 "#32770" "" $HWNDPARENT
  LazyProgress::Welcome /NOUNLOAD "$0" "$(^Name)"
  Pop $0
FunctionEnd
Function .onInstFailed
  LazyProgress::Dismiss /NOUNLOAD
FunctionEnd
Function un.onInstFailed
  LazyProgress::Dismiss /NOUNLOAD
FunctionEnd

; Tauri's CheckIfAppIsRunning runs directly after these hooks. Keep its
; localized message as the identifier and its OK/Cancel result as the decision.
!macro LazyRunningStrings prefix
  LangString ${prefix}LazyRunningTitle 1033 "$(^Name) is running"
  LangString ${prefix}LazyRunningWarning 1033 "Force quit $(^Name) to continue. Unsaved changes may be lost."
  LangString ${prefix}LazyForceQuit 1033 "Force quit"
!macroend
!insertmacro LazyRunningStrings ""
!insertmacro LazyRunningStrings "un."

!macro LazyRunningPrompt prefix
  ${IfNot} ${Silent}
  ${AndIf} $PassiveMode != 1
    Push $0
    nsis_tauri_utils::StrReplace "$(appRunningOkKill)" "{{product_name}}" "${PRODUCTNAME}"
    Pop $0
    LazyProgress::RunningPrompt /NOUNLOAD "$0" "$(${prefix}LazyRunningTitle)" "$(${prefix}LazyRunningWarning)" "$(${prefix}LazyForceQuit)"
    Pop $0
  ${EndIf}
!macroend
!macro NSIS_HOOK_PREINSTALL
  !insertmacro LazyRunningPrompt ""
!macroend
!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro LazyRunningPrompt "un."
!macroend

!macro LazyProgressComplete
  ${IfNot} ${Silent}
    LazyProgress::EndPrompt /NOUNLOAD
    ${If} $PassiveMode = 1
    ${OrIf} $UpdateMode = 1
      LazyProgress::CompleteNow /NOUNLOAD
    ${Else}
      LazyProgress::Complete /NOUNLOAD
    ${EndIf}
  ${EndIf}
!macroend

; Tauri creates interactive desktop links on Finish, after POSTINSTALL.
; Update only an existing link pointing to this installation, preserving
; its AppUserModelID, arguments, working directory and shortcut preferences.
Var LazyDesktopLink
Var LazyTarget
Var LazyShortcutIcon
Function LazySetIcon
  Pop $4
  ${IfNot} ${FileExists} "$4"
    Return
  ${EndIf}
  StrCpy $LazyShortcutIcon "$INSTDIR\LazyTerm-desktop.ico"
  ${IfNot} ${FileExists} "$LazyShortcutIcon"
    Return
  ${EndIf}
  !insertmacro IsShortcutTarget "$4" "$LazyTarget"
  Pop $3
  ${If} $3 != 1
    Return
  ${EndIf}
  !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r0 ""
  ${If} $0 P<> 0
    ${IUnknown::QueryInterface} $0 '("${IID_IPersistFile}", .r1)'
    ${If} $1 P<> 0
      ${IPersistFile::Load} $1 '("$4", ${STGM_READWRITE}).r2'
      ${If} $2 = 0
        ${IShellLink::SetIconLocation} $0 '("$LazyShortcutIcon", 0).r2'
        ${If} $2 = 0
          ${IPersistFile::Save} $1 '("$4", 1).r2'
          System::Call 'shell32::SHChangeNotify(i 0x2000, i 0x0005, w "$4", p 0)'
        ${EndIf}
      ${EndIf}
      ${IUnknown::Release} $1 ""
    ${EndIf}
    ${IUnknown::Release} $0 ""
  ${EndIf}
FunctionEnd

Function .onGUIEnd
  ${If} $LazyDesktopLink != ""
    Push "$LazyDesktopLink"
    Call LazySetIcon
  ${EndIf}
FunctionEnd

!macro NSIS_HOOK_POSTINSTALL
  StrCpy $LazyTarget "$INSTDIR\${MAINBINARYNAME}.exe"
  StrCpy $LazyDesktopLink "$DESKTOP\${PRODUCTNAME}.lnk"
  !if "${STARTMENUFOLDER}" != ""
    Push "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk"
  !else
    Push "$SMPROGRAMS\${PRODUCTNAME}.lnk"
  !endif
  Call LazySetIcon
  ${If} ${Silent}
  ${OrIf} $PassiveMode = 1
    Push "$LazyDesktopLink"
    Call LazySetIcon
  ${EndIf}
  !insertmacro LazyProgressComplete
!macroend
!macro NSIS_HOOK_POSTUNINSTALL
  !insertmacro LazyProgressComplete
!macroend
