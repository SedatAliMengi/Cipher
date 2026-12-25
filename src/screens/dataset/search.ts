// Accents and the Turkish dotless i don't have to be typed to find something
export const searchable = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i')
