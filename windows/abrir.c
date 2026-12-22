// "JN Comercial - Caixa.exe": o único programa que fica à vista na pasta.
//
// O programa em si (pasta Sistema) não consegue rodar de uma unidade de rede ou
// pendrive: o Windows bloqueia o isolamento de segurança das telas. Nesses casos
// este abridor mantém uma cópia em %LOCALAPPDATA%\JN Comercial\Sistema e roda de
// lá, informando a pasta original (--pasta) para o Backup e os Logins irem para ela.
#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#include <windows.h>
#include <shellapi.h>
#include <stdio.h>
#include <wchar.h>

#define MAX 4096
#define PROGRAMA L"SuperERP Mercadinho.exe"
static const wchar_t *TITULO = L"JN Comercial - Caixa";

static int existe(const wchar_t *path) {
  return GetFileAttributesW(path) != INVALID_FILE_ATTRIBUTES;
}
static int falha(const wchar_t *text) {
  MessageBoxW(NULL, text, TITULO, MB_OK | MB_ICONERROR);
  return 1;
}
static int ler(const wchar_t *path, char *out, DWORD size) {
  HANDLE f = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, 0, NULL);
  if (f == INVALID_HANDLE_VALUE) return 0;
  DWORD n = 0;
  BOOL ok = ReadFile(f, out, size - 1, &n, NULL);
  CloseHandle(f);
  out[n] = 0;
  return ok && n > 0;
}
static int fixo(const wchar_t *path) {
  if (path[0] == L'\\' && path[1] == L'\\') return 0; // \\servidor\pasta
  wchar_t root[4] = {path[0], L':', L'\\', 0};
  return GetDriveTypeW(root) == DRIVE_FIXED;
}

// Copia com o robocopy do próprio Windows, mostrando uma janela de espera.
static int copiar(const wchar_t *from, const wchar_t *to) {
  wchar_t tool[MAX], cmd[MAX * 2];
  GetSystemDirectoryW(tool, MAX);
  wcscat(tool, L"\\robocopy.exe");
  _snwprintf(cmd, MAX * 2, L"\"%ls\" \"%ls\" \"%ls\" /MIR /XF versao.txt /R:3 /W:2 /NFL /NDL /NJH /NJS /NP", tool, from, to);
  int w = 460, h = 130;
  HWND win = CreateWindowExW(WS_EX_TOPMOST, L"STATIC",
      L"\r\nPreparando o sistema neste computador...\r\n\r\nIsso acontece s\x00F3 na primeira vez e quando sai vers\x00E3o nova.",
      WS_POPUP | WS_BORDER | WS_VISIBLE | SS_CENTER,
      (GetSystemMetrics(SM_CXSCREEN) - w) / 2, (GetSystemMetrics(SM_CYSCREEN) - h) / 2,
      w, h, NULL, NULL, GetModuleHandleW(NULL), NULL);
  HFONT font = CreateFontW(-16, 0, 0, 0, FW_NORMAL, 0, 0, 0, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI");
  SendMessageW(win, WM_SETFONT, (WPARAM)font, TRUE);
  UpdateWindow(win);

  STARTUPINFOW si = {.cb = sizeof si};
  PROCESS_INFORMATION pi;
  DWORD code = 16;
  if (CreateProcessW(tool, cmd, NULL, NULL, FALSE, CREATE_NO_WINDOW, NULL, NULL, &si, &pi)) {
    while (MsgWaitForMultipleObjects(1, &pi.hProcess, FALSE, INFINITE, QS_ALLINPUT) == WAIT_OBJECT_0 + 1) {
      MSG m;
      while (PeekMessageW(&m, NULL, 0, 0, PM_REMOVE)) DispatchMessageW(&m);
    }
    GetExitCodeProcess(pi.hProcess, &code);
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
  }
  DestroyWindow(win);
  return code < 8; // no robocopy, 8 ou mais é erro
}

int WINAPI wWinMain(HINSTANCE a, HINSTANCE b, PWSTR args, int show) {
  static wchar_t root[MAX], source[MAX], run[MAX], exe[MAX], mark[MAX], copy[MAX], cmd[MAX * 3];
  char wanted[256] = "", have[256] = "";
  (void)a; (void)b; (void)show;

  GetModuleFileNameW(NULL, root, MAX);
  *wcsrchr(root, L'\\') = 0;
  _snwprintf(source, MAX, L"%ls\\Sistema", root);
  _snwprintf(exe, MAX, L"%ls\\" PROGRAMA, source);
  _snwprintf(mark, MAX, L"%ls\\versao.txt", source);
  if (!existe(exe) || !ler(mark, wanted, sizeof wanted))
    return falha(L"N\x00E3o encontrei a pasta \"Sistema\" ao lado deste programa.\n\n"
                 L"Extraia o .zip inteiro (bot\x00E3o direito > Extrair tudo) e abra de novo.");

  wcscpy(run, source);
  if (!fixo(root)) {
    wchar_t local[MAX];
    if (!GetEnvironmentVariableW(L"LOCALAPPDATA", local, MAX))
      return falha(L"N\x00E3o encontrei a pasta do usu\x00E1rio neste computador.");
    _snwprintf(run, MAX, L"%ls\\JN Comercial", local);
    CreateDirectoryW(run, NULL);
    wcscat(run, L"\\Sistema");
    CreateDirectoryW(run, NULL);
    _snwprintf(copy, MAX, L"%ls\\versao.txt", run);
    if (!ler(copy, have, sizeof have) || strcmp(have, wanted)) {
      // A marca de versão vai por último: uma cópia interrompida recomeça.
      DeleteFileW(copy);
      if (!copiar(source, run) || !CopyFileW(mark, copy, FALSE))
        return falha(L"N\x00E3o foi poss\x00EDvel preparar o sistema neste computador.\n\n"
                     L"Se o caixa j\x00E1 estiver aberto, feche e tente de novo. "
                     L"Verifique tamb\x00E9m a rede e o espa\x00E7o livre no disco C:.");
    }
    _snwprintf(exe, MAX, L"%ls\\" PROGRAMA, run);
  }

  // "S:\" terminaria em barra e escaparia as aspas; o programa recoloca a barra.
  _snwprintf(cmd, MAX * 3, L"\"%ls\" \"--pasta=%ls\" %ls", exe, root, args);
  STARTUPINFOW si = {.cb = sizeof si};
  PROCESS_INFORMATION pi;
  if (!CreateProcessW(exe, cmd, NULL, NULL, FALSE, 0, NULL, run, &si, &pi))
    return falha(L"O Windows n\x00E3o deixou abrir o sistema.\n\n"
                 L"Verifique se o antiv\x00EDrus bloqueou a pasta \"Sistema\".");
  AllowSetForegroundWindow(pi.dwProcessId);
  CloseHandle(pi.hThread);
  CloseHandle(pi.hProcess);
  return 0;
}
