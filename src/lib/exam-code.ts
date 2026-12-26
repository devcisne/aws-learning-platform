// The content stores "dva-c03", AWS writes "DVA-C03". One place, so the overview and the sidebar cannot disagree.
export const formatExamCode = (code: string): string => code.toUpperCase();

export const studyTitle = (code: string): string => `${formatExamCode(code)} Study`;
