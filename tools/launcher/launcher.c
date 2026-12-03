// Prisma Quantum launcher: starts the app with no console window.
// First run (Electron runtime missing): runs tools\first-run.bat in a console to install it, then starts the app.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shlwapi.h>

static wchar_t dir[MAX_PATH];

static BOOL exists(const wchar_t *p) { DWORD a = GetFileAttributesW(p); return a != INVALID_FILE_ATTRIBUTES && !(a & FILE_ATTRIBUTE_DIRECTORY); }

static BOOL run(wchar_t *cmdline, DWORD flags, BOOL wait) {
  STARTUPINFOW si = { sizeof(si) }; PROCESS_INFORMATION pi;
  if (!CreateProcessW(NULL, cmdline, NULL, NULL, FALSE, flags, NULL, dir, &si, &pi)) return FALSE;
  if (wait) WaitForSingleObject(pi.hProcess, INFINITE);
  CloseHandle(pi.hThread); CloseHandle(pi.hProcess);
  return TRUE;
}

int WINAPI wWinMain(HINSTANCE h, HINSTANCE p, LPWSTR args, int show) {
  wchar_t electron[MAX_PATH], setup[MAX_PATH], cmd[3 * MAX_PATH];
  GetModuleFileNameW(NULL, dir, MAX_PATH);
  PathRemoveFileSpecW(dir);
  wsprintfW(electron, L"%s\\node_modules\\electron\\dist\\electron.exe", dir);

  if (!exists(electron)) {
    wsprintfW(setup, L"%s\\tools\\first-run.bat", dir);
    if (!exists(setup)) { MessageBoxW(NULL, L"tools\\first-run.bat is missing. Please reinstall Prisma Quantum.", L"Prisma Quantum", MB_ICONERROR); return 1; }
    wsprintfW(cmd, L"cmd.exe /c \"\"%s\"\"", setup);
    if (!run(cmd, CREATE_NEW_CONSOLE, TRUE)) { MessageBoxW(NULL, L"Could not run the first-time setup.", L"Prisma Quantum", MB_ICONERROR); return 1; }
    if (!exists(electron)) return 1; // setup shows its own error message
  }
  wsprintfW(cmd, L"\"%s\" .", electron);
  if (!run(cmd, 0, FALSE)) { MessageBoxW(NULL, L"Could not start Prisma Quantum.", L"Prisma Quantum", MB_ICONERROR); return 1; }
  return 0;
}
