// The crop keeps one recognisable mark when a wide plate is seen on a phone.
export const PRINTS = {
  forest: { name: 'Fir Lake', medium: 'Digital woodcut study', focus: .91, ink: '#1b211c',
    alt: 'A dark, carved fir trunk frames a quiet lake. One leaning fir catches the light across the water.' },
  ocean: { name: 'Headland', medium: 'Digital aquatint study', focus: .70, ink: '#111e26',
    alt: 'A white seam of surf threads a slate arch and curls back into ink-blue water.' },
  mountain: { name: 'Snow Lake', medium: 'Digital lithograph study', focus: .74, ink: '#27272f',
    alt: 'Cloud breaks across folded blue rock. The pink summit is reflected in a strip of alpine lake.' },
  desert: { name: 'Dunes', medium: 'Digital monotype study', focus: .14, ink: '#2b1e28',
    alt: 'An ochre dune folds over a violet shadow. Two mesas stand in the apricot distance.' },
};

export const plateURL = (id, cover = false) => `/landscapes/${id}${cover ? '-cover' : ''}.webp`;
