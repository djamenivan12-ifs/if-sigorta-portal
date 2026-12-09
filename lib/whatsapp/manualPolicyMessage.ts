export function manualPolicyMessage(input:{phone:string;name:string;code:string;requestId:string;partner:boolean;language?:string|null}) {
 let phone=input.phone.replace(/\D/g,"");if(phone.startsWith("00"))phone=phone.slice(2);
 if(!/^[1-9]\d{7,14}$/.test(phone))return null;
 const link=input.partner?`https://ifsigorta.com/partenaire/dossiers/${encodeURIComponent(input.requestId)}`:`https://ifsigorta.com/suivi?code=${encodeURIComponent(input.code)}`;
 const language=input.language?.toLowerCase();
 const text=input.partner?`Bonjour ${input.name}, l’assurance du dossier ${input.code} est disponible. Vous pouvez la télécharger depuis votre espace partenaire : ${link}\nIF Sigorta`:
 language==="en"||language==="english"?`Hello ${input.name}, your insurance for application ${input.code} is available. Download it from your tracking page: ${link}\nIF Sigorta`:
 ["tr","turkish","türkçe","turkce"].includes(language??"")?`Merhaba ${input.name}, ${input.code} numaralı başvurunuzun sigorta poliçesi hazır. Takip sayfanızdan indirebilirsiniz: ${link}\nIF Sigorta`:
 `Bonjour ${input.name}, votre assurance pour le dossier ${input.code} est disponible. Téléchargez-la depuis votre page de suivi : ${link}\nIF Sigorta`;
 return {phone,text,url:`https://wa.me/${phone}?text=${encodeURIComponent(text)}`};
}
