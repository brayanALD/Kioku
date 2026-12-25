; Añadidos al instalador que genera Tauri.
;
; Al instalar, Tauri anota qué programa abría cada tipo de archivo para devolvérselo al
; desinstalar. Al actualizar anotaría al propio Kioku, y tras desinstalar los archivos
; quedarían apuntando a un programa que ya no existe.

!macro KIOKU_BEFORE_ASSOCIATE EXT
  ReadRegStr $R0 SHCTX "Software\Classes\.${EXT}" ""
  ${If} $R0 == "Kioku.Comic"
    ; Vuelve al programa anterior antes de que Tauri lo anote.
    ReadRegStr $R1 SHCTX "Software\Classes\.${EXT}" "Kioku.Comic_backup"
    ${If} $R1 == "Kioku.Comic"
      StrCpy $R1 ""
    ${EndIf}
    WriteRegStr SHCTX "Software\Classes\.${EXT}" "" "$R1"
  ${EndIf}
!macroend

!macro KIOKU_AFTER_UNASSOCIATE EXT
  ReadRegStr $R0 SHCTX "Software\Classes\.${EXT}" ""
  ${If} $R0 == ""
  ${OrIf} $R0 == "Kioku.Comic"
    DeleteRegValue SHCTX "Software\Classes\.${EXT}" ""
  ${EndIf}
  DeleteRegValue SHCTX "Software\Classes\.${EXT}" "Kioku.Comic_backup"
!macroend

; Los mismos tipos que "fileAssociations" en tauri.conf.json.
!macro NSIS_HOOK_PREINSTALL
  !insertmacro KIOKU_BEFORE_ASSOCIATE "cbz"
  !insertmacro KIOKU_BEFORE_ASSOCIATE "cbr"
  !insertmacro KIOKU_BEFORE_ASSOCIATE "cb7"
  !insertmacro KIOKU_BEFORE_ASSOCIATE "cbt"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  !insertmacro KIOKU_AFTER_UNASSOCIATE "cbz"
  !insertmacro KIOKU_AFTER_UNASSOCIATE "cbr"
  !insertmacro KIOKU_AFTER_UNASSOCIATE "cb7"
  !insertmacro KIOKU_AFTER_UNASSOCIATE "cbt"
!macroend
