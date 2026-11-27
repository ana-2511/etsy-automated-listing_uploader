@echo off
cd /d "%~dp0etsy-uploader\cloud"
"%~dp0runtime\node.exe" --test test.mjs metabase.test.mjs
pause
