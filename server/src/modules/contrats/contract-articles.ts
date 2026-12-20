export const contractArticles = [
  {
    title: "Article 1 : Durée de la location",
    body: "Le locataire déclare louer le véhicule ci-dessus désigné pour une durée de {{duree_jours}} jour(s) à compter du {{date_depart}} à {{heure_depart}}, et s'engage à le restituer le {{date_retour}} à {{heure_retour}}.",
  },
  {
    title: "Article 2 : Tarif de location",
    body: "Le véhicule est loué pour un tarif de {{tarif_jour}} DA hors taxes, par jour (24 heures) et par {{km_autorise}} km. Le kilométrage de départ est de {{km_depart}}, le kilométrage de retour sera de {{km_retour}}. Au-delà, chaque kilomètre supplémentaire sera facturé {{tarif_km_supplementaire}} DA.",
  },
  {
    title: "Article 3 : État du véhicule",
    body: "Le locataire s'engage à restituer le véhicule loué dans le même état qu'il l'a pris ; par conséquent, toute détérioration, de quelque nature qu'elle soit, incombera exclusivement à la charge du locataire. En cas d'immobilisation du véhicule, de toute nature, celui-ci sera considéré comme loué et tous les frais engendrés par cette immobilisation seront pris en charge par le locataire.",
  },
  {
    title: "Article 4 : Assurances",
    body: "Les conditions d'assurance du présent contrat sont les mêmes que celles figurant sur le contrat d'assurance souscrit par le loueur. Le locataire est responsable de toute conduite contraire à ces conditions.",
  },
  {
    title: "Article 5 : Le retard",
    body: "Un retard de moins de 2 heures sera facturé {{tarif_retard_heure}} DA par heure ; au-delà, le client doit s'acquitter d'une journée supplémentaire. Si le locataire souhaite garder le véhicule au-delà de la date prévue, il doit en aviser le loueur 48 (quarante-huit) heures à l'avance. Dans le cas contraire, le véhicule est considéré comme volé.",
  },
  {
    title: "Article 6 : Usage du véhicule",
    body: "Le locataire s'interdit strictement d'utiliser le véhicule : hors du territoire national ; dans des conditions interdites par la loi.",
  },
  {
    title: "Article 7 : Litiges",
    body: "À défaut d'un règlement amiable, tout litige sera soumis à la justice.",
  },
] as const;
