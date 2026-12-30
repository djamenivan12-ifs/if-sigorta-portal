@echo off
setlocal
title IF AUTO - Verification de la connexion Skyline
pushd "%~dp0..\worker" || exit /b 1
set "WRANGLER_SEND_METRICS=false"
set "WRANGLER_HIDE_BANNER=true"
set "CI=true"
if not exist "..\skyline\node_modules\playwright-core\index.mjs" goto unavailable
if not exist "node_modules\wrangler\bin\wrangler.js" goto unavailable
node scripts\assert-preview-config.mjs >nul || goto unavailable
node --check ..\skyline\connect.mjs || goto unavailable
node --check scripts\record-if-auto-check.mjs || goto unavailable
if /i "%~1"=="--check" (
  echo Verification locale terminee. Aucune connexion.
  popd
  exit /b 0
)
if not "%~1"=="" goto unavailable
echo IF AUTO - Preproduction uniquement
echo Ce controle ouvre Chrome et enregistre le resultat dans IF AUTO.
echo Connectez-vous uniquement sur https://skylinegroupsigorta.com/login
echo Cliquez une seule fois sur Giris Yap puis laissez Chrome se fermer.
echo Aucun devis, achat ou envoi de dossier.
choice /c ON /n /m "Ouvrir la connexion Skyline maintenant ? [O/N] "
if not "%errorlevel%"=="1" goto done
node ..\skyline\connect.mjs --supervised-login | node scripts\record-if-auto-check.mjs --remote-preview
if errorlevel 1 goto incomplete
echo Controle enregistre. Actualisez la rubrique IF AUTO de la preproduction.
goto done
:unavailable
echo Configuration de preproduction indisponible. Aucun controle lance.
goto failed
:incomplete
echo Verification incomplete. Controlez IF AUTO avant toute nouvelle tentative.
:failed
popd
if /i not "%~1"=="--check" pause
exit /b 1
:done
popd
pause
exit /b 0
