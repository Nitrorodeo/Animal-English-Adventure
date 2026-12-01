/**
 * Phrases d'interface prononcées à voix haute. Elles sont construites ICI, et seulement ici,
 * pour que le catalogue des voix (src/audio/voiceCatalog.ts) génère exactement les mêmes textes
 * que ceux que l'interface demande de dire.
 */
import { GREETING_WELCOMES } from './activities/basic';
import { FAMILY_LINES, STAGE_NAMES } from './dialogues';
import { fillLine } from '../engine/dialogue';
import type { BiomeDef, SpeciesDef } from './types';

export const NAME_ERRORS: Readonly<Record<string, { fr: string; en: string }>> = {
  empty: { en: 'Please type a name!', fr: 'Écris un prénom avec des lettres.' },
  too_long: { en: 'This name is too long!', fr: 'Ce prénom est trop long (18 lettres au plus).' },
  same_name: { en: 'This name is taken!', fr: 'Le frère ou la sœur porte déjà ce prénom.' },
};

export const SEX_CHOICE = { boy: 'A boy', girl: 'A girl' } as const;

/** Écran du prénom de la joueuse (src/ui/NameSetup.tsx), dit par le narrateur. */
export const NAME_SCREEN = {
  ask: { en: "What's your name?", fr: 'Comment tu t’appelles ?' },
  listen: { en: 'Listen! How do we say your name?', fr: 'Écoute ! Comment on dit ton prénom ?' },
} as const;

/** Phrase du bouton « Écouter » du réglage de vitesse : l'accueil de Leo, déjà enregistré. */
export const SPEED_SAMPLE = {
  text: fillLine(GREETING_WELCOMES.lion!.adult, { actorName: 'Leo' }).en,
  role: 'father',
} as const;

/**
 * Ce que dit un bébé quand on le touche : sa façon de parler grandit avec lui
 * (demande du parent du 2026-11-19 : « un système cohérent pour faire grandir les bébés »).
 */
export const STAGE_OPENERS: Readonly<Record<string, { en: string; fr: string }>> = {
  newborn: { en: 'Goo goo! Play with me!', fr: 'Areuh ! Joue avec moi !' },
  little: { en: 'Can we play?', fr: 'On joue ?' },
  young: { en: "Let's go on an adventure!", fr: 'On part à l’aventure !' },
  companion: { en: 'I have an idea!', fr: 'J’ai une idée !' },
};

/**
 * Rituel « Bonne nuit » (bouton 🌙 de l'habitat) : la famille se dit bonne nuit et s'endort.
 * Le prénom de la joueuse est affiché ; la voix dit « Good night! » (règle de voiceKey.ts).
 */
export const BEDTIME = {
  mother: { en: 'Good night, {playerName}!', fr: 'Bonne nuit, {playerName} !' },
  baby: { en: 'Good night, Mummy! Good night, Daddy!', fr: 'Bonne nuit, maman ! Bonne nuit, papa !' },
  father: { en: 'Sweet dreams, everyone!', fr: 'Faites de beaux rêves, tout le monde !' },
  wake: { en: 'Good morning! The sun is up!', fr: 'Bonjour ! Le soleil est levé !' },
} as const;

/**
 * Chatouilles et câlins (2026-11-20) : un appui long sur un personnage, hors activité.
 * Les bébés rient, les parents font un câlin. Les phrases tournent, toujours dans le même ordre.
 */
export const CUDDLES = {
  baby: [
    { en: 'Hee, hee! That tickles!', fr: 'Hi, hi ! Ça chatouille !', icon: '😆' },
    { en: 'Ha, ha, ha! Again! Again!', fr: 'Ha, ha, ha ! Encore ! Encore !', icon: '🤭' },
    { en: 'I love you!', fr: 'Je t’aime !', icon: '💕' },
    { en: 'Stop, stop! Ha, ha!', fr: 'Arrête, arrête ! Ha, ha !', icon: '😂' },
  ],
  parent: [
    { en: 'Aww! A big hug!', fr: 'Oh ! Un gros câlin !', icon: '🤗' },
    { en: 'I love you too!', fr: 'Moi aussi, je t’aime !', icon: '💕' },
    { en: 'Mmm, a warm hug! Thank you!', fr: 'Mmm, un câlin tout chaud ! Merci !', icon: '🥰' },
  ],
} as const;

/** Autocollant du jour (fin de la première activité de la journée). */
export const STICKER_OFFER = { en: 'A sticker for you! Pick one!', fr: 'Un autocollant pour toi ! Choisis-en un !' } as const;

/** Cadeau du soir (remplace l'autocollant du jour, 2026-11-24) : dit par le personnage qui apporte les paquets. */
export const GIFT_OFFER = { en: 'A present for our home! Pick one!', fr: 'Un cadeau pour notre maison ! Choisis-en un !' } as const;

/** Ce que dit le bébé sur la carte « il grandit ». */
/** le bébé réclame un jeu jamais fait avec lui (sa carte « ✨ New! » est la première du menu) */
export const NEW_GAME_WISH = { en: "Let's play a new game! We never played it!", fr: 'Jouons à un nouveau jeu ! On n’y a jamais joué !' } as const;
export const BIGGER_NOW = { en: "Look at me! I'm bigger now!", fr: 'Regarde-moi ! Je suis plus grand maintenant !' } as const;

/**
 * Bouton du bébé touché avant d'avoir réussi assez de jeux (engine/birth.ts) : le narrateur annonce, puis chaque
 * parent à qui il reste des jeux dit combien (1 à 3, jamais plus).
 */
export const BIRTH_SOON = { en: "A baby is coming soon! Let's play!", fr: 'Un bébé arrive bientôt ! Jouons !' } as const;
export const BIRTH_LEFT = [
  { en: 'Play one more game with me!', fr: 'Joue encore à un jeu avec moi !' },
  { en: 'Play two games with me!', fr: 'Joue à deux jeux avec moi !' },
  { en: 'Play three games with me!', fr: 'Joue à trois jeux avec moi !' },
] as const;

export const say = {
  /** « a rainbow » → « A rainbow! » (choix et carte des autocollants) */
  sticker: (en: string) => `${en.charAt(0).toUpperCase()}${en.slice(1)}!`,
  /** « a kite » → « A kite! » (ouverture du paquet du soir) */
  gift: (en: string) => `${en.charAt(0).toUpperCase()}${en.slice(1)}!`,
  /** photo de naissance de l'album souvenir */
  albumBorn: (babyName: string) => fillLine(FAMILY_LINES.welcomeBaby, { babyName }).en,
  title: (playerName: string) => `Hello, ${playerName}! Let's go on an adventure!`,
  /** la maman de la famille accueille la joueuse en arrivant dans un lieu */
  hello: (playerName: string) => `Hello, ${playerName}!`,
  /** l'animal félicite la joueuse à la fin d'une aventure ou d'une activité */
  bravo: (playerName: string) => `Well done, ${playerName}! You did it!`,
  biomeWelcome: (biome: Pick<BiomeDef, 'nameEn'>) => `Welcome to ${biome.nameEn}! ${FAMILY_LINES.tapAnimal.en}`,
  actorCall: (actorName: string) => `${actorName}! ${FAMILY_LINES.whoToPlay.en}`,
  /** appel d'un bébé : selon son stade de croissance */
  babyCall: (babyName: string, stageId: string) => `${babyName}! ${STAGE_OPENERS[stageId]?.en ?? FAMILY_LINES.whoToPlay.en}`,
  growUp: (babyName: string, stageId: string) => `${fillLine(FAMILY_LINES.growUp, { babyName }).en} ${babyName} is a ${STAGE_NAMES[stageId]?.en ?? stageId} now!`,
  continent: (nameEn: string) => nameEn,
  continentPrompt: (nameEn: string) => `${nameEn}. Choose an animal!`,
  speciesPick: (s: Pick<SpeciesDef, 'nameEn'>) => `The ${s.nameEn}!`,
  /** mot du décor touché : groupe nominal validé, sinon le mot seul */
  decorWord: (np: { en: string } | undefined, word: string) => (np ? `${np.en}!` : word),
  /** « Try again! » suivi de l'indice déjà rempli */
  tryAgain: (hintEn: string) => `${FAMILY_LINES.tryAgain.en} ${hintEn}`,
  /** titre d'une aventure ou d'une activité (carte « 🔊 ») */
  cardTitle: (titleEn: string) => titleEn,
  treasure: (nameEn: string) => `A new treasure: ${nameEn}!`,
  placeName: (p: Pick<BiomeDef, 'nameEn'>) => `${p.nameEn}!`,
};

/** 📷 : au déclic, un animal de la famille crie « Cheese! » (le bébé s'il y en a un, sinon Papa). */
export const CHEESE = { en: 'Cheese!', fr: 'Ouistiti !' } as const;

/**
 * Anniversaire d'un bébé qui grandit (2026-11-25) : un gâteau avec une bougie par stade franchi ; on souffle les
 * bougies en les touchant, on les compte, puis toute la famille chante. Le prénom est écrit, pas dit (« Happy birthday! »).
 */
export const BIRTHDAY = {
  title: { en: 'Happy birthday, {babyName}!', fr: 'Joyeux anniversaire, {babyName} !' },
  blow: { en: 'Blow out the candles! Touch them!', fr: 'Souffle les bougies ! Touche-les !' },
  count: [
    { en: 'One!', fr: 'Une !' },
    { en: 'Two!', fr: 'Deux !' },
    { en: 'Three!', fr: 'Trois !' },
  ],
  sing: { en: 'Happy birthday!', fr: 'Joyeux anniversaire !' },
  photo: { en: 'A birthday photo!', fr: 'Une photo d’anniversaire !' },
} as const;

/** Mot de la semaine, choisi par le parent (espace parents) : annoncé en arrivant dans un décor qui le montre. */
export const WEEK_WORD = {
  intro: { en: 'Word of the week!', fr: 'Le mot de la semaine !' },
  find: { en: 'Can you find it?', fr: 'Tu le trouves ?' },
  found: { en: 'Yes! The word of the week!', fr: 'Oui ! Le mot de la semaine !' },
} as const;

/** « Répète après moi » (micro, option des parents) : rien n'est envoyé ni gardé, la voix est seulement réécoutée. */
export const MIC = {
  turn: { en: 'Your turn! Say it!', fr: 'À toi ! Dis-le !' },
  listen: { en: "Listen! It's you!", fr: 'Écoute ! C’est toi !' },
} as const;
