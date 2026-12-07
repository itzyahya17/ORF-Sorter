Unicode true
SetCompressor /SOLID lzma
SetCompressorDictSize 64
!include "MUI2.nsh"

!define NAME "ORF Sorter"
!define VER "1.0.0"
!define PUB "Yahya Automation"
!define UKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ORF Sorter"

Name "${NAME}"
OutFile "ORF-Sorter-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\ORF Sorter"
InstallDirRegKey HKCU "Software\ORF Sorter" "Path"
RequestExecutionLevel user
BrandingText "${NAME} ${VER}  |  ${PUB}"
ManifestDPIAware true
ShowInstDetails nevershow
ShowUninstDetails nevershow

VIProductVersion "${VER}.0"
VIAddVersionKey "ProductName" "${NAME}"
VIAddVersionKey "CompanyName" "${PUB}"
VIAddVersionKey "FileDescription" "${NAME} Setup"
VIAddVersionKey "FileVersion" "${VER}"
VIAddVersionKey "ProductVersion" "${VER}"
VIAddVersionKey "LegalCopyright" "© ${PUB}"

!define MUI_ICON "stage\app\icons\orf_sorter.ico"
!define MUI_UNICON "stage\app\icons\orf_sorter.ico"
!define MUI_ABORTWARNING
!define MUI_ABORTWARNING_TEXT "Stop installing ORF Sorter?"
!define MUI_WELCOMEFINISHPAGE_BITMAP "art\w.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "art\w.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "art\h.bmp"
!define MUI_HEADERIMAGE_UNBITMAP "art\h.bmp"
!define MUI_WELCOMEPAGE_TITLE "Welcome to ORF Sorter"
!define MUI_WELCOMEPAGE_TEXT "ORF Sorter sorts the genes GeneMark predicted in a bacterial genome by their start codon, and shows every protein in 3D.$\r$\n$\r$\nEverything it needs is included, so nothing else has to be installed. It installs for your Windows account only and does not need administrator rights.$\r$\n$\r$\nClick Next to continue."
!define MUI_LICENSEPAGE_TEXT_TOP "ORF Sorter is free to use under the MIT License. Please read it before installing."
!define MUI_LICENSEPAGE_TEXT_BOTTOM "Click I Agree to continue."
!define MUI_DIRECTORYPAGE_TEXT_TOP "ORF Sorter will be installed in this folder. Your settings, history and saved 3D structures are kept if you install over an older version."
!define MUI_FINISHPAGE_TITLE "ORF Sorter is ready"
!define MUI_FINISHPAGE_TEXT "ORF Sorter is installed. You can open it any time from the Start menu.$\r$\n$\r$\nThe first time it opens, a short setup asks where your files are and how 3D structures should load."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION OpenApp
!define MUI_FINISHPAGE_RUN_TEXT "Open ORF Sorter now"
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Add a shortcut to the desktop"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION DeskLink
!define MUI_FINISHPAGE_LINK "Open the ORF Sorter website"
!define MUI_FINISHPAGE_LINK_LOCATION "https://orf-sorter.pages.dev"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "stage\LICENSE.txt"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function DeskLink
  CreateShortCut "$DESKTOP\ORF Sorter.lnk" "$INSTDIR\python\pythonw.exe" '"$INSTDIR\app\orf_sorter.py"' "$INSTDIR\app\icons\orf_sorter.ico" 0 SW_SHOWNORMAL "" "Sort genes by start codon"
FunctionEnd

Function OpenApp
  Exec '"$INSTDIR\python\pythonw.exe" "$INSTDIR\app\orf_sorter.py"'
FunctionEnd

Section "Install"
  SetOutPath "$INSTDIR"
  ; the program files are replaced, your settings, history and saved structures are kept
  RMDir /r "$INSTDIR\python"
  File /r "stage\python"
  File /r "stage\app"
  File /r "stage\sample_data"
  File "stage\installed.txt"
  File "stage\LICENSE.txt"
  WriteUninstaller "$INSTDIR\Uninstall ORF Sorter.exe"

  CreateShortCut "$SMPROGRAMS\ORF Sorter.lnk" "$INSTDIR\python\pythonw.exe" '"$INSTDIR\app\orf_sorter.py"' "$INSTDIR\app\icons\orf_sorter.ico" 0 SW_SHOWNORMAL "" "Sort genes by start codon"

  WriteRegStr HKCU "Software\ORF Sorter" "Path" "$INSTDIR"
  WriteRegStr HKCU "${UKEY}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${UKEY}" "DisplayVersion" "${VER}"
  WriteRegStr HKCU "${UKEY}" "Publisher" "${PUB}"
  WriteRegStr HKCU "${UKEY}" "DisplayIcon" "$INSTDIR\app\icons\orf_sorter.ico"
  WriteRegStr HKCU "${UKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UKEY}" "URLInfoAbout" "https://orf-sorter.pages.dev"
  WriteRegStr HKCU "${UKEY}" "UninstallString" '"$INSTDIR\Uninstall ORF Sorter.exe"'
  WriteRegDWORD HKCU "${UKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  ; only the app is removed, the input and output folders you picked stay where they are
  Delete "$DESKTOP\ORF Sorter.lnk"
  Delete "$SMPROGRAMS\ORF Sorter.lnk"
  RMDir /r "$INSTDIR\python"
  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\sample_data"
  Delete "$INSTDIR\installed.txt"
  Delete "$INSTDIR\LICENSE.txt"
  Delete "$INSTDIR\Uninstall ORF Sorter.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UKEY}"
  DeleteRegKey HKCU "Software\ORF Sorter"
SectionEnd
