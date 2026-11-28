-- L'amministratore è definito da User.role, non più dall'email nel codice.
UPDATE "User" SET role = 'ADMIN' WHERE email = 'studenti@conservatorio.ch';
