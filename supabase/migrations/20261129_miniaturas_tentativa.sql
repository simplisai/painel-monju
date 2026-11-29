-- Fila de miniaturas não pode travar em vídeo sem imagem: registra a tentativa e volta a tentar
-- só depois de 7 dias.
alter table public.midias add column if not exists miniatura_tentada_em timestamptz;
create index if not exists midias_miniatura_fila_idx on public.midias (conta, miniatura_tentada_em nulls first) where miniatura_arquivo is null;
