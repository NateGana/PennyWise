# PennyWise – Student Budget Planner

*Your Money, Your Goals, Your Future.*

PennyWise is a personal budgeting web app made for a Midwifery student in the Philippines who lives on a
limited allowance and wants to become financially independent. It runs entirely in the browser, with no
backend, no account and no internet connection needed.

## Features

- **Dashboard** – personalised greeting, balance, allowance, expenses and savings cards, budget progress,
  a recommended daily spending amount, recent transactions, savings progress, spending donut chart,
  encouraging tips and upcoming deadlines.
- **Allowance tracker** – add, edit and delete allowance from different sources; filter by date and source;
  see when the next allowance is expected.
- **Expense tracker** – add, edit, delete, search and filter; 28 default categories (daily needs, education,
  midwifery, personal, savings) plus custom ones; Need / Want tagging; payment methods; duplicate warning.
- **Midwifery planner** – school requirements (estimated vs actual cost, deadline, priority, status),
  a clinical duty budget, upcoming school expenses, and an estimated-vs-actual comparison. Purchases are
  saved as real expenses so every other page stays in sync.
- **Budget planner** – a monthly budget plus budget lines (groups of categories) with green / orange / red
  indicators. Going over a limit only warns; it never blocks an expense.
- **Savings goals** – multiple goals with progress, add / withdraw money, history, and a celebration when a
  goal is reached. Transfers move money out of the available balance once and are never counted as spending.
- **Financial calendar** – month view of allowance, expenses, savings and deadlines; click a day for details;
  add reminders.
- **Reports** – this week, this month, last month, last 3 months or a custom range. Monthly and weekly
  spending, category breakdown, income vs expenses, savings growth, needs vs wants, midwifery expenses,
  a transaction summary and CSV export.
- **Smart suggestions** – simple rule-based tips written in plain JavaScript from the user's own records.
  There is no AI service behind them.
- **Settings** – name and profile, starting balance, allowance frequency, monthly budget, currency display
  (PHP by default), light / dark mode, notification preferences, category management, JSON backup and
  restore, CSV export, remove sample data, and full reset (with confirmation).

## How to run

1. Unzip the folder.
2. Open `index.html` in any modern browser (Chrome, Edge, Firefox, Safari).

That's all. On first launch you can choose sample data or a clean account. On a phone, open the file from
your browser, or host the folder on any static host (GitHub Pages, Netlify) and add it to your home screen.

## How the money is calculated

- **Available balance** = starting balance + all allowance − all expenses − money moved into savings
  (money taken out of a goal returns to the balance).
- **Savings contributions** are stored separately from expenses, so they are never counted twice.
  Expenses saved under the *Savings* categories are turned into savings contributions automatically.
- **Monthly figures** use the selected month. **Remaining budget** = budget − expenses in that month.
- **Daily spending amount** = remaining budget (capped by the available balance) ÷ days left in the month,
  today included. It recalculates whenever records change.
- **Savings progress** = saved ÷ target × 100.
- Budget colours: green below 80 % used, orange from 80 % to the limit, red once over the limit.

## Folder structure

```
PennyWise/
├── index.html
├── css/
│   ├── style.css         design tokens, typography, page shell
│   ├── components.css    buttons, forms, cards, modals, toasts
│   ├── dashboard.css     page layouts (dashboard, budget, calendar, ...)
│   └── responsive.css    tablet and phone layouts, bottom navigation
├── js/
│   ├── app.js            routing, theme, welcome screen, quick-add menu
│   ├── storage.js        localStorage, validation, backup / restore
│   ├── calc.js           all balance, budget and savings calculations
│   ├── insights.js       rule-based suggestions
│   ├── sample.js         removable sample data
│   ├── utils.js, icons.js, ui.js, charts.js
│   └── dashboard.js, transactions.js, allowance.js, budget.js, savings.js,
│       midwifery.js, calendar.js, reports.js, settings.js
├── assets/icons/         logo and favicon
└── README.md
```

## Data and privacy

Everything is saved in the browser's `localStorage` on this device. There is no server and no cloud copy.
`localStorage` is **not encrypted**, so avoid using PennyWise on a shared computer. Never enter bank
passwords or card numbers. Clearing browser data erases your records, so use
**Settings → Export all data** now and then to keep a backup file.

## Notes

- Charts are small hand-written SVG charts (no Chart.js), and icons are inline SVG, so the app has no
  required downloads and works offline. Only the optional Google Fonts link needs internet; without it the
  app falls back to Georgia and the system font.
- Browsers keep `localStorage` per address, so data opened from `file://` is separate from data on a hosted copy.
