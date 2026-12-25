// The content stores "dva-c02", AWS writes "DVA-C02". One place, so the overview and the sidebar cannot disagree.
export const formatExamCode = (code: string): string => code.toUpperCase();

export const studyTitle = (code: string): string => `${formatExamCode(code)} Study`;
