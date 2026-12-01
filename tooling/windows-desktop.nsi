Unicode true
Name "Dozu"
OutFile "${SETUP_FILE}"
InstallDir "$PROGRAMFILES64\Dozu"
RequestExecutionLevel admin
SetCompressor lzma
SetCompressorDictSize 32
ShowInstDetails show
ShowUninstDetails show

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "WordFunc.nsh"
!include "x64.nsh"
!include "nsDialogs.nsh"

!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Dozu"
!define CRT_KEY "Software\Microsoft\VisualStudio\14.0\VC\Runtimes\x64"
Var DeleteChoice
Var DeleteCheckbox
Var InstallMutex

!macro HoldInstallMutex
    System::Call 'kernel32::CreateMutexW(p 0, i 0, w "Global\Dozu.WindowsSetup") p.r0 ?e'
    Pop $1
    ${If} $0 == 0
    ${OrIf} $1 == 183
        MessageBox MB_ICONSTOP "Another Dozu setup or uninstall is in progress." /SD IDOK
        Abort
    ${EndIf}
    StrCpy $InstallMutex $0
!macroend

VIProductVersion "${PRODUCT_VERSION}.0"
VIAddVersionKey "ProductName" "Dozu"
VIAddVersionKey "FileDescription" "Dozu Windows x64 Setup"
VIAddVersionKey "FileVersion" "${PRODUCT_VERSION}.0"
VIAddVersionKey "ProductVersion" "${PRODUCT_VERSION}"
VIAddVersionKey "LegalCopyright" "Dozu contributors"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
UninstPage custom un.DataChoice un.ConfirmDataChoice
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
    ${IfNot} ${IsNativeAMD64}
        MessageBox MB_ICONSTOP "Dozu requires Windows x64." /SD IDOK
        Abort
    ${EndIf}
    SetRegView 64
    SetShellVarContext all
    !insertmacro HoldInstallMutex
    StrCpy $INSTDIR "$PROGRAMFILES64\Dozu"
    StrLen $0 $INSTDIR
    ${If} $0 > ${MAX_INSTALL_ROOT}
        MessageBox MB_ICONSTOP "The Program Files path is too long for the bundled runtime." /SD IDOK
        Abort
    ${EndIf}
    System::Call 'kernel32::GetFileAttributesW(w "$PROGRAMFILES64") i.r0'
    IntOp $1 $0 & 0x410
    ${If} $0 == -1
    ${OrIf} $1 != 16
        MessageBox MB_ICONSTOP "Program Files is missing or redirected." /SD IDOK
        Abort
    ${EndIf}
    ReadRegStr $0 HKLM "${UNINSTALL_KEY}" "InstallLocation"
    StrCpy $R0 ''
    ${If} $0 == $INSTDIR
        StrCpy $R0 '-RegisteredInstall'
    ${ElseIf} $0 != ''
        MessageBox MB_ICONSTOP "Dozu is registered to a different installation directory." /SD IDOK
        Abort
    ${EndIf}
    System::Call 'kernel32::GetDiskFreeSpaceExW(w "$PROGRAMFILES64", *l.r0, p 0, p 0) i.r1'
    System::Int64Op $0 < ${MINIMUM_FREE_BYTES}
    Pop $2
    ${If} $1 == 0
    ${OrIf} $2 == 1
        MessageBox MB_ICONSTOP "Dozu requires at least 10 GB of free space." /SD IDOK
        Abort
    ${EndIf}
    System::Call 'kernel32::GetDiskFreeSpaceExW(w "$TEMP", *l.r0, p 0, p 0) i.r1'
    System::Int64Op $0 < ${MINIMUM_TEMP_BYTES}
    Pop $2
    ${If} $1 == 0
    ${OrIf} $2 == 1
        MessageBox MB_ICONSTOP "The Windows temporary folder has insufficient free space for setup." /SD IDOK
        Abort
    ${EndIf}
FunctionEnd

Function CheckVisualCpp
    ReadRegDWORD $0 HKLM "${CRT_KEY}" "Installed"
    ReadRegStr $1 HKLM "${CRT_KEY}" "Version"
    StrCpy $2 $1 1
    ${If} $2 == "v"
        StrCpy $1 $1 "" 1
    ${EndIf}
    ${If} $0 == 1
    ${AndIf} $1 != ""
        ${VersionCompare} "$1" "${VC_VERSION}" $2
        ${If} $2 != 2
            Push 1
            Return
        ${EndIf}
    ${EndIf}
    Push 0
FunctionEnd

Function FindVisualCpp
    Call CheckVisualCpp
    Pop $0
    ${If} $0 == 0
        SetRegView 32
        Call CheckVisualCpp
        Pop $0
        SetRegView 64
    ${EndIf}
    Push $0
FunctionEnd

Function RequireVisualCpp
    Call FindVisualCpp
    Pop $0
    ${If} $0 == 1
        DetailPrint "Compatible Microsoft Visual C++ runtime already installed."
        Return
    ${EndIf}
    InitPluginsDir
    SetOutPath "$PLUGINSDIR"
    File /oname=vc_redist.x64.exe "${VC_INSTALLER}"
    StrCpy $0 -1
    ClearErrors
    ExecWait '"$PLUGINSDIR\vc_redist.x64.exe" /install /quiet /norestart' $0
    ${If} $0 == 3010
    ${OrIf} $0 == 1641
        SetRebootFlag true
        Return
    ${EndIf}
    ${If} $0 == 0
    ${OrIf} $0 == 1638
        Call FindVisualCpp
        Pop $0
        ${If} $0 == 1
            Return
        ${EndIf}
    ${EndIf}
    MessageBox MB_ICONSTOP "The Microsoft Visual C++ runtime could not be installed." /SD IDOK
    Abort
FunctionEnd

Section "Dozu" Install
    Call RequireVisualCpp
    InitPluginsDir
    SetOutPath "$PLUGINSDIR"
    File /oname=7za.exe "${PAYLOAD_EXTRACTOR}"
    SetCompress off
    File /oname=payload.7z "${PAYLOAD_ARCHIVE}"
    SetCompress auto
    File /oname=install-payload.ps1 "${INSTALL_HELPER}"
    File /oname=Installer-7Zip-License.txt "${EXTRACTOR_LICENSE}"
    WriteUninstaller "$PLUGINSDIR\Uninstall.exe"
    SetOutPath "$WINDIR"
    DetailPrint "Preparing bundled Dozu services."
    StrCpy $0 -1
    ClearErrors
    ExecWait '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\install-payload.ps1" -InstallDirectory "$INSTDIR" -Version "${PRODUCT_VERSION}" -Extractor "$PLUGINSDIR\7za.exe" -Archive "$PLUGINSDIR\payload.7z" -Uninstaller "$PLUGINSDIR\Uninstall.exe" -License "$PLUGINSDIR\Installer-7Zip-License.txt" $R0' $0
    ${If} $0 != 0
    ${AndIf} $0 != 2
        MessageBox MB_ICONSTOP "Dozu setup could not finish. Close Dozu, use a current setup version, and retry." /SD IDOK
        Abort
    ${EndIf}
    ${If} $0 == 2
        DetailPrint "Dozu was installed. Run setup again to finish removing previous program files."
    ${EndIf}
    WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayName" "Dozu"
    WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayVersion" "${PRODUCT_VERSION}"
    WriteRegStr HKLM "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
    WriteRegStr HKLM "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
    WriteRegDWORD HKLM "${UNINSTALL_KEY}" "NoModify" 1
    WriteRegDWORD HKLM "${UNINSTALL_KEY}" "NoRepair" 1
    CreateShortcut "$SMPROGRAMS\Dozu.lnk" "$INSTDIR\Dozu.exe"
SectionEnd

Function un.onInit
    StrCpy $DeleteChoice ${BST_UNCHECKED}
    SetShellVarContext all
    SetRegView 64
    !insertmacro HoldInstallMutex
    ${If} $INSTDIR != "$PROGRAMFILES64\Dozu"
        Abort
    ${EndIf}
    ReadRegStr $0 HKLM "${UNINSTALL_KEY}" "InstallLocation"
    ${If} $0 != $INSTDIR
        Abort
    ${EndIf}
    Push "$PROGRAMFILES64"
    Call un.AssertPlainDirectory
    System::Call 'kernel32::GetFileAttributesW(w "$PROGRAMFILES64\Dozu.old") i.r0'
    System::Call 'kernel32::GetFileAttributesW(w "$PROGRAMFILES64\Dozu.new") i.r1'
    ${If} $0 != -1
    ${OrIf} $1 != -1
        MessageBox MB_ICONSTOP "Run Dozu setup again to finish the previous installation before uninstalling." /SD IDOK
        Abort
    ${EndIf}
    Push "$INSTDIR"
    Call un.AssertPlainDirectory
FunctionEnd

Function un.DataChoice
    !insertmacro MUI_HEADER_TEXT "Local Dozu data" "Keep your data or delete this Windows user's local workspace."
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
        Abort
    ${EndIf}
    ${NSD_CreateLabel} 0 0 100% 26u "By default, uninstall keeps your local data for a future reinstall."
    Pop $0
    ${NSD_CreateCheckbox} 0 32u 100% 12u "Permanently delete local Dozu data for this Windows user"
    Pop $DeleteCheckbox
    ${NSD_SetState} $DeleteCheckbox $DeleteChoice
    nsDialogs::Show
FunctionEnd

Function un.ConfirmDataChoice
    ${NSD_GetState} $DeleteCheckbox $DeleteChoice
    ${If} $DeleteChoice == ${BST_CHECKED}
        MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "Permanently delete this Windows user's local database, files, credentials, and settings?" /SD IDNO IDYES confirmed
        Abort
    ${EndIf}
    confirmed:
FunctionEnd

Function un.AssertPlainDirectory
    Pop $0
    System::Call 'kernel32::GetFileAttributesW(w r0) i.r1'
    ${If} $1 != -1
        IntOp $2 $1 & 0x410
        ${If} $2 != 16
            MessageBox MB_ICONSTOP "An installed directory was redirected or replaced. Uninstall was stopped." /SD IDOK
            Abort
        ${EndIf}
    ${EndIf}
FunctionEnd

Section "Uninstall"
    InitPluginsDir
    SetOutPath "$PLUGINSDIR"
    File /oname=windowsStorage.ps1 "${STORAGE_HELPER}"
    SetOutPath "$WINDIR"
    StrCpy $1 '-CheckUninstall'
    ${If} $DeleteChoice == ${BST_CHECKED}
        StrCpy $1 '-DeleteLocalData'
    ${EndIf}
    StrCpy $0 -1
    ExecWait '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\windowsStorage.ps1" $1' $0
    ${If} $0 != 0
        MessageBox MB_ICONSTOP "Uninstall could not complete safely. Close Dozu and try again from the Windows account that owns its data. A failed data deletion may leave some files for the next attempt." /SD IDOK
        Abort
    ${EndIf}
    ClearErrors
    !include "${REMOVE_PAYLOAD}"
    Delete "$INSTDIR\.dozu-setup"
    Delete "$INSTDIR\Installer-7Zip-License.txt"
    ${If} ${Errors}
        MessageBox MB_ICONSTOP "Some Dozu files could not be removed. Close Dozu and retry uninstall." /SD IDOK
        Abort
    ${EndIf}
    Delete "$SMPROGRAMS\Dozu.lnk"
    DeleteRegKey HKLM "${UNINSTALL_KEY}"
    Delete "$INSTDIR\Uninstall.exe"
    RMDir "$INSTDIR"
SectionEnd
