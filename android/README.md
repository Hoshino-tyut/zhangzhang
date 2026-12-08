# 账账 Android 预览

这是账账手机网页的 Android 安装壳，不是另起一套账本。需要先运行你的自托管账账服务器。首次启动填写地址，App 会打开该服务器的 `/mobile`。顶栏「账账 · 服务器」可换地址或重连。账本仍保存在你的服务器。

- 正式版只接受正常验证的 HTTPS 地址。预览 APK 可在确认警告后连接私有 IPv4 的 HTTP，用于同一 Wi-Fi 下测试，不要用它登录正式账本。
- 通过 Android 的系统文件选择器，把你主动选择的账单交给网页导入。网页和服务器版本需要包含手机账单导入功能。App 不读屏、不监听通知、不扫文件，也不索取存储权限。
- App 将网页导航限制在所选来源，并拦截 WebView 交给 App 的跨站请求；它不是独立的网络防火墙，请只连接你信任的账账服务器。基于外站的登录、地图等不保证可用。切换服务器会清除 WebView 的登录和本地站点数据，不删除服务器账本。
- Android 8.0（API 26）起。预览包的应用 ID 为 `app.zhangzhang.mobile.preview`，与正式版分开，不是应用商店发布包。

## 构建预览 APK

需要 JDK 17、Android SDK Platform 35、Build Tools 35.0.0。可在 Android Studio 打开本目录后使用 Gradle 8.11.1，运行 `gradle :app:assembleDebug`，产物在 `app/build/outputs/apk/debug/`。

Windows 也可以直接用 SDK 构建和验证，不下载 Gradle：

```powershell
.\build-debug.ps1 -JavaHome 'C:\path\to\jdk-17' -Platform "$env:ANDROID_HOME\platforms\android-35" -BuildTools "$env:ANDROID_HOME\build-tools\35.0.0"
```

APK 在 `build/manual-preview/zhangzhang-android-preview.apk`。该脚本先验证地址和同源规则，再编译、对齐、签名和校验 APK；测试密钥只留在本机，不用于正式签名。

## 自测

用预览账本验证连接和返回；在导入页点「选择文件」，选取虚构的 CSV/XLSX 账单，确认能预览，取消选择后可以重试。输入一个不可信的 HTTP 域名应被拒绝；正式构建应拒绝所有 HTTP 地址。
