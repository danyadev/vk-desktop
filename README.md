# VK Desktop

<img width="1156" height="983" src="https://github.com/user-attachments/assets/d589aef4-579a-4de4-a39a-b5a835032acb" />

## Скачать VK Desktop

Все версии приложения со списком изменений расположены в
[разделе релизов](https://github.com/danyadev/vk-desktop/releases).

Поддерживаются Windows 7+ (x86 и x64), macOS 10.13+ (Intel и Apple Silicon) и Linux (x64 и ARM64)

## Как открыть DevTools в приложении

Windows и Linux: `Ctrl + Shift + I`  
macOS: `Cmd + Option + I`

## Если macOS блокирует запуск приложения

Приложение распространяется без официальной платной подписи Apple,
поэтому при первом запуске macOS может показать предупреждение.

Разрешить запуск можно в системных настройках:
«Конфиденциальность и безопасность» → «Всё равно открыть».

Также можно воспользоваться следующей командой в Терминале:

```bash
xattr -rd com.apple.quarantine "/Applications/VK Desktop.app"
```

## Сборка приложения

У вас должен быть установлен [Node.js](http://nodejs.org) 22.22.2+, 24.15.0+ или 26+ и [Git](https://git-scm.com/downloads).

Для установки зависимостей нужен yarn:
```bash
npm install -g yarn
```

Скачайте репозиторий и установите зависимости:
```bash
git clone https://github.com/danyadev/vk-desktop.git
cd vk-desktop
yarn install
```

Для запуска приложения из исходников в режиме разработки:
```bash
yarn dev
```

Для сборки приложения:
```bash
yarn build
```

После сборки все файлы будут находиться в папке `app`.
