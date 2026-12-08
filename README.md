# PULSE – EmpowerED school portals

Three separate web portals that share one theme:

- `student/` – grades, schedule, account balance, document requests
- `teacher/` – classes, gradebook, attendance, advisory class
- `admin/` – users and access, enrollment, sections, announcements, settings

Each portal has its own sign-in and only accepts its own kind of account.

## Run locally

```
python -m http.server 5517
```

Then open http://localhost:5517.

## Status

Demo build: data is mock data stored in the browser (localStorage), and demo passwords are on each sign-in page.
Role separation is client-side only until the database and server-side authentication are added.
