#if Arch == "x64"
  #define AppSource "..\app\win-unpacked"
#elif Arch == "x32"
  #define AppSource "..\app\win-ia32-unpacked"
#else
  #error Unsupported architecture
#endif

#define AppVersion GetEnv("npm_package_version")
#define AppFileVersion GetVersionNumbersString(AddBackslash(SourcePath) + AppSource + "\VK Desktop.exe")

#if AppVersion == ""
  #error Missing application version
#endif

[Setup]
AppId=ru.danyadev.vkdesktop
AppName=VK Desktop
AppVersion={#AppVersion}
VersionInfoVersion={#AppFileVersion}
AppPublisher=danyadev
AppPublisherURL=https://vk.com/tsx
AppSupportURL=https://vk.com/vk_desktop_app
AppUpdatesURL=https://github.com/danyadev/vk-desktop/releases

#if Arch == "x64"
  SetupArchitecture=x64
  ArchitecturesAllowed=x64compatible
#endif
ArchitecturesInstallIn64BitMode=x64compatible

DefaultDirName={localappdata}\Programs\VK Desktop
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
SetupMutex=ru.danyadev.vkdesktop.Setup

OutputDir=..\app
OutputBaseFilename=VK Desktop Setup {#Arch}
SetupIconFile=icon.ico
UninstallDisplayName=VK Desktop
UninstallDisplayIcon={app}\VK Desktop.exe

Compression=lzma2/normal
SolidCompression=yes
LZMANumBlockThreads=2
WizardStyle=modern dynamic
ShowLanguageDialog=auto

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "russian"; MessagesFile: "compiler:Languages\Russian.isl"
Name: "ukrainian"; MessagesFile: "compiler:Languages\Ukrainian.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#AppSource}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\VK Desktop"; Filename: "{app}\VK Desktop.exe"
Name: "{userdesktop}\VK Desktop"; Filename: "{app}\VK Desktop.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\VK Desktop.exe"; Description: "{cm:LaunchProgram,VK Desktop}"; Flags: nowait postinstall skipifsilent
