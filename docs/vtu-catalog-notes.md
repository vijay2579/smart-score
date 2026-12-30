# VTU catalog / normalizer notes (staging project oxzejyvnegziudlolxow only)

Sources (official, verified byte-identical to live VTU links on 2026-12-17):
- https://vtu.ac.in/b-e-scheme-syllabus/  (2022: /pdf/2022_3to8/, 2025: /pdf/2025syll3to8/)
- PDFs parsed: 2022 CSE 38csesch, ISE 38issch, ECE ecesch+5ecesch, EEE 34eesch+58eesch,
  CIVIL civsch+58civsch, MECH mecsch+58mecsch, AIDS 38aidssch, AIML 38aimlsch, DS 38dssch,
  TE(ETC) etsch+5etsch+6etsch+7etsch; 2025 CSE 34csesch, ISE 34issch, EEE 34eeesch, EC 34ecsch,
  CIVIL 34civilsch, MECH 34mecsch, AIDS 34aidssch, AIML 34aimlsch, DS 34dssch, TE 34etcsch.
  (2025 5th-8th scheme PDFs not yet published for most branches.)
- Parsed data lives in /home/ubuntu/vtu (txt/, lay/, recs.json, final_common.json).

DB (staging): table vtu_course (211 verified common_code rows, checksum-verified),
functions vtu_lookup_course(uuid,text), vtu_resolve_branches(uuid,text) (maps AIDS -> "AI & DS").
Stored branch codes: CSE ISE EC EEE CIVIL MECH "AI & DS" "AI & ML" DS TE COMMON.
Scheme ids: 2022 = 31effc8a-f2c7-42f6-bce3-2bd81e2791ab, 2025 = 2355b974-8433-4d83-b06d-e353deae98c4.

Header findings: semester printed as 3 / 03 / 3rd / III / Third (also typos "Thrid"), combined
"First/Second", "1 & 2", "VII and VIII"; codes "BCS402", "BCS 402", "1BCS302" (2025), OCR "IBCS302",
placeholders "BCS306x", lab suffix "BME504L"; scheme: 1B->2025, B->2022, 2-digit prefix (17/18/21)->20XX.

Code: single normalizer supabase/functions/_shared/vtu-normalize.ts; embedded copy in
handle-paper-upload (python3 scripts/embed_vtu_normalize.py); tests node scripts/check-vtu-normalize.mjs.
