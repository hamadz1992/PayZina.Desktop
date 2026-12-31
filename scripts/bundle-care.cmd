@echo off
setlocal
set "DESKTOP=%~dp0.."
set "CARE=%~dp0..\..\PayZina.Care"
if defined PAYZINA_CARE_SOURCE set "CARE=%PAYZINA_CARE_SOURCE%"
if not exist "%CARE%\Advanced.cs" (
  echo Set PAYZINA_CARE_SOURCE to your updated PayZina.Care source folder.
  exit /b 1
)
set "NSIS=%ProgramFiles(x86)%\NSIS\makensis.exe"
if not exist "%NSIS%" set "NSIS=%ProgramFiles%\NSIS\makensis.exe"
if not exist "%NSIS%" set "NSIS=makensis.exe"
pushd "%CARE%" || exit /b 1
call build.cmd
if errorlevel 1 goto failed
"%NSIS%" -INPUTCHARSET UTF8 setup.nsi
if errorlevel 1 goto failed
copy /Y "PayZinaCare-Setup-1.0.8.exe" "%DESKTOP%\build\PayZinaCare-Setup-1.0.8.exe" >nul
if errorlevel 1 goto failed
popd
exit /b 0
:failed
popd
exit /b 1
