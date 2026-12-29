-- 34_etat_imprime.sql: Add 'imprime' ("تم الطباعة") state before 'en_cours' in etat enum
ALTER TYPE public.etat ADD VALUE IF NOT EXISTS 'imprime' BEFORE 'en_cours';
