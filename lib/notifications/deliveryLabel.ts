export function deliveryLabel(status:string|null,delivery:string|null) {
 const labels:Record<string,string>={accepted:"Accepté par le fournisseur — livraison non confirmée",sent:"Expédié — livraison non confirmée",delivered:"Livraison confirmée",read:"Lu sur WhatsApp",failed:"Échec — envoi ou livraison non confirmé",bounced:"E-mail rejeté par la messagerie",suppressed:"Envoi bloqué par le fournisseur",complained:"Signalé comme indésirable",delivery_delayed:"Livraison retardée"};
 if(delivery&&labels[delivery])return labels[delivery];
 if(status==="sent")return "Accepté par le fournisseur — livraison non confirmée";
 if(status==="failed")return labels.failed;
 if(status==="processing")return "Envoi en cours — résultat non confirmé";
 return "En attente d’envoi";
}
