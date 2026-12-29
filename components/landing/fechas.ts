// Tarjeta ficticia de la portada: cierra el 20 y vence el 5.
export const CLOSING = 20
export const DUE_DAY = 5
export const MONTHS = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre']
export const dayMonth = (s: string) => `${Number(s.slice(8))} de ${MONTHS[Number(s.slice(5, 7)) - 1]}`
