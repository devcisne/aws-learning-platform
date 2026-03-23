type MappableValue = string | number | boolean | null | undefined;

export const toDefinedStringEntries = (
    valueByKey: Record<string, MappableValue>,
): Array<[string, string]> => {
    return Object.entries(valueByKey).flatMap(([key, value]) => {
        if (value === undefined || value === null || value === '') {
            return [];
        }

        return [[key, String(value)] as [string, string]];
    });
};
