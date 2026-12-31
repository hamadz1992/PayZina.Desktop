!define CARE_SETUP_PATH "${__FILEDIR__}\PayZinaCare-Setup-1.0.8.exe"
!include "nsDialogs.nsh"

!macro customPageAfterChangeDir
  Var CareSelected
  Var CareCheckbox
  Page custom CarePageShow CarePageLeave
  Function CarePageShow
    !insertmacro MUI_HEADER_TEXT "مكونات إضافية" "اختر ما تريد تثبيته مع PayZina"
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}
    ${NSD_CreateCheckbox} 0 12u 100% 18u "تثبيت برنامج الصيانة PayZina Care"
    Pop $CareCheckbox
    ${If} $CareSelected == "1"
      ${NSD_Check} $CareCheckbox
    ${Else}
      ${NSD_Uncheck} $CareCheckbox
    ${EndIf}
    ${NSD_CreateLabel} 0 38u 100% 40u "أداة اختيارية لفحص قاعدة البيانات وإنشاء نسخ الطوارئ وإصلاح التحديثات. يمكن تثبيتها دون اتصال بالإنترنت."
    Pop $0
    nsDialogs::Show
  FunctionEnd
  Function CarePageLeave
    ${NSD_GetState} $CareCheckbox $CareSelected
  FunctionEnd
!macroend

!macro customInstall
  ${ifNot} ${isUpdated}

    SetDetailsView show

    DetailPrint "=========================================="
    DetailPrint "PayZina Database Setup"
    DetailPrint "Checking local PostgreSQL installation..."
    DetailPrint "=========================================="

    nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\resources\bazaar-postgres-setup.ps1"'
    Pop $0

    ${if} $0 != 0
      DetailPrint "ERROR: PostgreSQL database setup failed."
      DetailPrint "Exit code: $0"
      MessageBox MB_ICONSTOP "PayZina database setup failed.$\r$\nReview installation details for more information."
      Abort
    ${endIf}

    DetailPrint "Database setup completed successfully."

    IfFileExists "$TEMP\bazaar-admin-pin.txt" 0 no_admin_pin

    FileOpen $1 "$TEMP\bazaar-admin-pin.txt" r
    IfErrors no_admin_pin

    FileRead $1 $2
    FileClose $1
    Delete "$TEMP\bazaar-admin-pin.txt"

    DetailPrint "Initial administrator account created."

    MessageBox MB_ICONINFORMATION "PayZina is ready!$\r$\n$\r$\nUsername: admin$\r$\nInitial password: $2$\r$\nKeep this password safe."

    no_admin_pin:

    DetailPrint "PayZina installation preparation completed."
    DetailPrint "=========================================="

  ${endIf}

  ; Run on first installs and upgrades. This repairs only store_settings,
  ; whose owner must match bazaar_app for migration 030 ALTER TABLE.
  DetailPrint "Checking PayZina store_settings ownership..."
  nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\resources\repair-bazaar-db-ownership.ps1"'
  Pop $0
  ${if} $0 != 0
    DetailPrint "ERROR: PayZina database ownership repair failed."
    DetailPrint "Exit code: $0"
    MessageBox MB_ICONSTOP "PayZina could not prepare the database for this update.$\r$\nYour database was not deleted or reset. Review the installation log and contact support."
    Abort
  ${endIf}
  DetailPrint "PayZina store_settings ownership is ready."

  ; Only launch Care after the main database setup has succeeded.
  ${If} $CareSelected == "1"
    File "/oname=$INSTDIR\resources\PayZinaCare-Setup-1.0.8.exe" "${CARE_SETUP_PATH}"
    ${StdUtils.ExecShellAsUser} $0 "$INSTDIR\resources\PayZinaCare-Setup-1.0.8.exe" "open" "/S"
  ${EndIf}
!macroend
