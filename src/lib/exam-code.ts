// The exam code as people write it: the content stores it in lower case ("dva-c02"), AWS writes "DVA-C02". One place,
// so the overview and the sidebar cannot disagree.
export const formatExamCode = (code: string): string => code.toUpperCase();

// The name the app goes by in its sidebar and in the header of a running quiz.
export const studyTitle = (code: string): string => `${formatExamCode(code)} Study`;
