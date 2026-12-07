export function nextRequestAction(status:string,mustClaim=false) {
 if(mustClaim)return {title:"Prendre en charge ce dossier",description:"Attribuez-vous le dossier avant de commencer le traitement.",href:"#request-actions"};
 const actions:Record<string,{title:string;description:string;href:string}>={
 draft:{title:"Vérifier les informations",description:"Contrôlez les informations et les pièces nécessaires.",href:"#section-1"},
 waiting_payment:{title:"Attendre le justificatif du client",description:"Le traitement reprendra lorsque le justificatif de paiement sera reçu.",href:"#section-4"},
 payment_review:{title:"Vérifier le paiement",description:"Comparez le justificatif et le montant attendu avant de confirmer ou refuser.",href:"#section-4"},
 payment_confirmed:{title:"Sélectionner l’assureur",description:"Le paiement est confirmé. Choisissez l’assureur pour préparer la police.",href:"#request-actions"},
 policy_preparation:{title:"Préparer la police",description:"Vérifiez la période et ajoutez les polices nécessaires.",href:"#section-5"},
 policy_available:{title:"Dossier terminé",description:"Les polices sont disponibles. Consultez les documents enregistrés.",href:"#section-5"},
 payment_rejected:{title:"Attendre un justificatif corrigé",description:"Le client doit transmettre un nouveau justificatif de paiement.",href:"#section-4"},
 cancelled:{title:"Dossier annulé",description:"Ce dossier n’est plus à traiter. Il sera archivé lors du nettoyage hebdomadaire.",href:"#section-6"},
 };
 return actions[status]??{title:"Vérifier le dossier",description:"Consultez son historique avant toute action.",href:"#section-6"};
}
export function missingRequestDocuments(types:string[],hasKimlik:boolean){return ["passport",...(hasKimlik?["kimlik_front","kimlik_back"]:[])].filter(type=>!types.includes(type));}
