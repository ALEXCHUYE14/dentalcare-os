import { isDeciduous, isUpper } from '../../utils/teeth';

export type ToothForm = 'incisivo' | 'canino' | 'premolar' | 'molar';

/** Alto que ocupa la vista oclusal; debajo o encima va la vista vestibular. */
export const OCCLUSAL_BOX = 40;

interface Form {
  /** Vista vestibular de una pieza superior: raíz arriba (y=0), borde oclusal abajo (y≈60) */
  crown: string;
  root: string;
  /** Raíz palatina, visible detrás en los molares superiores */
  backRoot?: string;
  canals: string;
  /** Mitad del ancho de la corona */
  half: number;
  /** Contorno desde la cara oclusal en un recuadro de 40×40, con vestibular arriba */
  occlusal: string;
  grooves: string;
}

export const FORMS: Record<ToothForm, Form> = {
  incisivo: {
    crown: 'M13.5 36 C16 33 24 33 26.5 36 C28 42 30 50 29.5 57 C29 60 27 60.5 20 60.5 C13 60.5 11 60 10.5 57 C10 50 12 42 13.5 36 Z',
    root: 'M14 37 C14 24 16.5 8 20 3.5 C23.5 8 26 24 26 37 Z',
    canals: 'M20 8 V45',
    half: 9.5,
    occlusal: 'M4.5 14 C9 6 31 6 35.5 14 C37.5 21 33 31 26 34 C22 35.5 18 35.5 14 34 C7 31 2.5 21 4.5 14 Z',
    grooves: 'M10 13.5 C16 11.5 24 11.5 30 13.5 M16 28 C18 26 22 26 24 28',
  },
  canino: {
    crown: 'M13 36 C16 33 24 33 27 36 C29.5 42 31 48 29.5 53 C27.5 56 23.5 59 20 62 C16.5 59 12.5 56 10.5 53 C9 48 10.5 42 13 36 Z',
    root: 'M13.5 37 C13 24 16 5 20 1 C24 5 27 24 26.5 37 Z',
    canals: 'M20 6 V45',
    half: 9.5,
    occlusal: 'M20 3.5 C27 4.5 34 12 35 19 C34.5 27 27 35.5 20 36.5 C13 35.5 5.5 27 5 19 C6 12 13 4.5 20 3.5 Z',
    grooves: 'M10 19 C15 16.5 25 16.5 30 19 M20 19 V29',
  },
  premolar: {
    crown: 'M12.5 36 C16 33 24 33 27.5 36 C30.5 42 31.5 49 30 54 C27 57 23 58 20 60.5 C17 58 13 57 10 54 C8.5 49 9.5 42 12.5 36 Z',
    root: 'M13 37 C12.5 24 15.5 9 20 4.5 C24.5 9 27.5 24 27 37 Z',
    canals: 'M20 9 V45',
    half: 10.5,
    occlusal: 'M20 3 C30 3 34.5 11 34.5 20 C34.5 29 30 37 20 37 C10 37 5.5 29 5.5 20 C5.5 11 10 3 20 3 Z',
    grooves: 'M12 20 C16 22 24 22 28 20 M12 20 L10 16 M12 20 L10 24 M28 20 L30 16 M28 20 L30 24',
  },
  molar: {
    crown: 'M7 36 C13 33 27 33 33 36 C36.5 42 37.5 49 36 55 C34 59.5 30 61 27.5 60 C25 59 22 56.5 20 56.5 C18 56.5 15 59 12.5 60 C10 61 6 59.5 4 55 C2.5 49 3.5 42 7 36 Z',
    root: 'M7.5 37 C5.5 26 5.5 12 9.5 5 C13.5 8 16 18 17 26 C18 30 22 30 23 26 C24 18 26.5 8 30.5 5 C34.5 12 34.5 26 32.5 37 Z',
    backRoot: 'M14.5 36 C15 20 17 5 20 2 C23 5 25 20 25.5 36 Z',
    canals: 'M10.5 9 C10.5 20 12 32 17 42 M29.5 9 C29.5 20 28 32 23 42 M16 43 H24',
    half: 16.5,
    occlusal: 'M9 4 C13 1.5 17 4 20 4 C23 4 27 1.5 31 4 C36 5.5 38 10 37 15 C36 18 36 22 37 25 C38 30 36 34.5 31 36 C27 38.5 23 36 20 36 C17 36 13 38.5 9 36 C4 34.5 2 30 3 25 C4 22 4 18 3 15 C2 10 4 5.5 9 4 Z',
    grooves: 'M9 20 C13 17.5 16 21.5 20 20 C24 18.5 27 22.5 31 20 M20 20 C19 15 21 11 20 7 M20 20 C21 25 19 29 20 33',
  },
};

/** Forma y ancho relativo de la corona según la pieza FDI. */
export function toothShape(n: number): { form: ToothForm; scale: number } {
  const pos = n % 10;
  const temp = isDeciduous(n);
  const form: ToothForm = pos <= 2 ? 'incisivo' : pos === 3 ? 'canino' : pos <= 5 && !temp ? 'premolar' : 'molar';
  let scale = 1;
  if (form === 'incisivo') scale = isUpper(n) ? (pos === 1 ? 1.25 : 1) : 0.85;
  else if (n % 10 === 8) scale = 0.9;
  return { form, scale: temp ? scale * 0.88 : scale };
}
