// Recognized signature from the authorized live observation: all five identity
// controls populated and disabled. A blank form alone never proves not_found.
const identityKeys=["birthDate","firstName","lastName","gender","nationality"];
const all=(shape,nonempty,disabled)=>identityKeys.every(k=>shape?.[k]?.nonempty===nonempty&&shape?.[k]?.disabled===disabled);
export function classifyLookupTransition(before,after){
 if(!all(before,false,false))return "invalid_baseline";
 if(all(after,true,true))return "found_signature";
 if(all(after,false,false))return "unresolved_empty";
 return "unresolved_partial";
}
