/**
 * 启动器 exe 的源码：双击即可启动默认实例。
 *
 * 编译方式见同目录的 build.mjs（`pnpm run build:exe`），产物是本目录的
 * `dsh-gensokyo.exe`。生成启动脚本时管理器直接读这份产物、原样写进用户目录，
 * 因此改完这个文件必须重跑那条命令，否则写出去的还是旧 exe。
 *
 * 图标不在这里：`launcher.rc` 把 `ico.ico` 声明成资源，由 build.mjs 编译后挂到产物上。
 *
 * 它做的事：取自身所在目录 → 拼出同目录的 `dsh-gensokyo.cmd` → 交给
 * `%COMSPEC%` 跑 `/s /c ""<路径>""` → 等它结束 → 退出码原样返回。脚本里固化着
 * 管理器入口与基础文件夹，exe 自己不含任何路径。
 *
 * 几处不能随手推翻的写法：
 *
 * - **不链接 C 运行库**（编译参数里的 `/NODEFAULTLIB`，入口 `mainCRTStartup`）：
 *   一链接 libcmt 产物就变成 124 KB，内嵌进源码后体积翻三十倍，而这里用到的
 *   `lstrcpy`、`CreateProcessW` 全在 kernel32 里。代价是 `memset` 要自己写一个——
 *   编译器会为一个结构体清零生成对它的调用。
 * - **缓冲区全是静态的**：局部大数组会让编译器插入 `__chkstk`（运行库里的栈探测
 *   函数），不链接运行库就找不到它。
 * - **路径用 `/s` 加两层引号传**：目录名带空格、`&`、`^`、括号时，`/c "<路径>"`
 *   会被 cmd 的引号规则拆坏。实测 `/s /c ""<路径>""` 能过全部四种；成对 `%` 仍是
 *   死路（cmd 在拿到路径之前就展开 `%VAR%`），无法转义。
 * - **用 `CreateProcessW` 而不是 ShellExecute**：后者拿不到子进程句柄，因而拿不到
 *   退出码。
 */
#include <windows.h>

/** 缓冲区长度：路径与命令行都要装得下 Windows 的最长路径。 */
#define BUF 520

/** 同目录下脚本的名字。 */
#define CMD L"dsh-gensokyo.cmd"

/**
 * 缓冲区长度由「装得下最长的自身路径，再加上脚本名」定出来，不靠两个数恰好不撞。
 *
 * 原来的写法里 `g_cmd` 也是 `BUF`：它要先装下 `g_exe`（最长 519 个字符），再追加脚本名。
 * 路径超过 503 个字符时这一步就越界了。那段区间在普通安装里够不到（`MAX_PATH` 是 260），
 * 但启用长路径支持时够得到，而代码本身没有任何东西拦住它。
 *
 * 现在 `g_cmd` 比 `g_exe` 长出脚本名那一截，装下「最长自身路径 + 脚本名 + 结尾 0」在
 * 定义上就成立，路径多长都不越界。`g_args` 同理按它要装的内容算：`/s /c ""`（8 个字符）
 * 加 `g_cmd`，再加收尾的两个引号与结尾 0。
 */
#define CMD_MAX (sizeof(CMD) / sizeof(CMD[0]))
#define ARGS_PREFIX 8
#define ARGS_SUFFIX 3
#define ARGS_MAX (ARGS_PREFIX + BUF + CMD_MAX + ARGS_SUFFIX)

static wchar_t g_exe[BUF];
static wchar_t g_cmd[BUF + CMD_MAX];
static wchar_t g_comspec[BUF];
static wchar_t g_args[ARGS_MAX];

/**
 * 转成 UTF-8 后写往 stderr 的暂存区。
 *
 * 一个宽字符最多编成 3 个字节，因此它要按最长那条消息（`g_cmd`）的 3 倍算。原来写死 2048：
 * 路径长起来时 `WideCharToMultiByte` 会在那里静默截断，报错信息里的路径就只剩前半截。
 */
static char g_narrow[(BUF + CMD_MAX) * 3];
static STARTUPINFOW g_si;
static PROCESS_INFORMATION g_pi;

/** 不链接运行库，但编译器会为结构体清零生成对 memset 的调用，因此自己给一个。 */
void *memset(void *dst, int c, size_t n) {
    unsigned char *p = (unsigned char *)dst;
    while (n--) *p++ = (unsigned char)c;
    return dst;
}

/**
 * 往标准错误写一行。控制台走 WriteConsoleW，被重定向时转成 UTF-8 走 WriteFile：
 * 后者只认控制台句柄，重定向到管道或文件时一个字都写不出来。
 * @param text 要写的内容。
 */
static void say(const wchar_t *text) {
    HANDLE err = GetStdHandle(STD_ERROR_HANDLE);
    DWORD mode = 0;
    DWORD written = 0;
    if (GetConsoleMode(err, &mode)) {
        WriteConsoleW(err, text, (DWORD)lstrlenW(text), &written, NULL);
        return;
    }
    int bytes = WideCharToMultiByte(CP_UTF8, 0, text, -1, g_narrow, (int)sizeof(g_narrow), NULL, NULL);
    if (bytes > 1) WriteFile(err, g_narrow, (DWORD)(bytes - 1), &written, NULL);
}

/** 入口：不链接运行库时由链接器的 `/ENTRY` 直接指向这里。 */
void mainCRTStartup(void) {
    DWORD n = GetModuleFileNameW(NULL, g_exe, BUF);
    if (n == 0 || n >= BUF) {
        say(L"无法定位 exe 自身路径\n");
        ExitProcess(1);
    }
    wchar_t *slash = g_exe + lstrlenW(g_exe) - 1;
    while (slash > g_exe && *slash != L'\\') slash--;
    *(slash + 1) = L'\0';
    lstrcpyW(g_cmd, g_exe);
    lstrcatW(g_cmd, CMD);
    if (GetFileAttributesW(g_cmd) == INVALID_FILE_ATTRIBUTES) {
        say(L"找不到 ");
        say(g_cmd);
        say(L"\nexe 与 cmd 必须在同一目录下成对使用\n");
        ExitProcess(1);
    }
    DWORD cl = GetEnvironmentVariableW(L"COMSPEC", g_comspec, BUF);
    if (cl == 0 || cl >= BUF) lstrcpyW(g_comspec, L"cmd.exe");
    lstrcpyW(g_args, L"/s /c \"\"");
    lstrcatW(g_args, g_cmd);
    lstrcatW(g_args, L"\"\"");
    g_si.cb = sizeof(g_si);
    g_si.lpReserved = NULL;
    g_si.lpDesktop = NULL;
    g_si.lpTitle = NULL;
    g_si.dwX = 0;
    g_si.dwY = 0;
    g_si.dwXSize = 0;
    g_si.dwYSize = 0;
    g_si.dwXCountChars = 0;
    g_si.dwYCountChars = 0;
    g_si.dwFillAttribute = 0;
    g_si.dwFlags = 0;
    g_si.wShowWindow = 0;
    g_si.cbReserved2 = 0;
    g_si.lpReserved2 = NULL;
    g_si.hStdInput = NULL;
    g_si.hStdOutput = NULL;
    g_si.hStdError = NULL;
    g_pi.hProcess = NULL;
    g_pi.hThread = NULL;
    g_pi.dwProcessId = 0;
    g_pi.dwThreadId = 0;
    if (!CreateProcessW(g_comspec, g_args, NULL, NULL, TRUE, 0, NULL, NULL, &g_si, &g_pi)) {
        say(L"无法启动 cmd.exe\n");
        ExitProcess(1);
    }
    WaitForSingleObject(g_pi.hProcess, INFINITE);
    DWORD code = 1;
    GetExitCodeProcess(g_pi.hProcess, &code);
    CloseHandle(g_pi.hThread);
    CloseHandle(g_pi.hProcess);
    ExitProcess(code);
}
