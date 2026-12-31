@echo off
setlocal
set "DESKTOP=%~dp0.."
set "CARE=%~dp0..\..\PayZina.Care"
if defined PAYZINA_CARE_SOURCE set "CARE=%PAYZINA_CARE_SOURCE%"
if not exist "%CARE%\Advanced.cs" (
  echo Run npm run dist:win:care from PayZina.Desktop.
  exit /b 1
)
if not exist "%PAYZINA_CARE_NSIS%" (
  echo NSIS unavailable. Run npm run dist:win:care from PayZina.Desktop.
  exit /b 1
)
pushd "%CARE%" || exit /b 1
call build.cmd
if errorlevel 1 goto failed
call "%PAYZINA_CARE_NSIS%" -INPUTCHARSET UTF8 setup.nsi
if errorlevel 1 goto failed
copy /Y "PayZinaCare-Setup-1.0.8.exe" "%DESKTOP%\build\PayZinaCare-Setup-1.0.8.exe" >nul
if errorlevel 1 goto failed
popd
exit /b 0
:failed
popd
exit /b 1
