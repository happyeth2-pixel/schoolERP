# School ERP

School management system for Ethiopian private schools: students and families, attendance, marks and report cards, fees and payments, accounting, HR and payroll, inventory, procurement, library, and Telegram-style chat. Laravel 12 + Inertia + React, in English, Amharic, Afaan Oromo and Tigrinya.

- Developer documentation: [docs/developer/School_ERP_Developer_Documentation.pdf](docs/developer/School_ERP_Developer_Documentation.pdf)
- User guide: [docs/user-manual/School_ERP_User_Guide.pdf](docs/user-manual/School_ERP_User_Guide.pdf)

```bash
composer install && npm install
cp .env.example .env && php artisan key:generate
php artisan migrate --seed      # demo accounts: owner@demo.test / password
composer run dev
```
