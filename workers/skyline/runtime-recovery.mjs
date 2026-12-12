// Portable, pure recovery policy for a future scoped Cloudflare runner.
// No credentials, network, session persistence, live claims or purchase action.
// It intentionally cannot grant permission to issue or complete a real policy.
const phases=new Set(["idle","reserved","form_verified","quote_verified","intent_uncertain","debit_verified","documents_verified","completion_uncertain","completed"]);
const sessions=new Set(["authenticated","expired","challenge","unknown"]);
const incidents=new Set(["none","connection_lost","timeout","browser_closed","provider_changed","gate_closed","revision_changed","invalid_document","response_lost"]);
const base={mode:"recovery_policy_preview",purchaseAuthorized:false,automaticPurchaseRetry:false,liveOperationAllowed:false};
export function planRecovery(input){
 const result=(action,reason,extra={})=>({...base,action,reason,...extra});
 if(!input||!phases.has(input.phase)||!sessions.has(input.session)||!incidents.has(input.incident)||typeof input.gatesVerified!=="boolean"||typeof input.revisionMatches!=="boolean")return result("manual_review","invalid_runtime_state");
 const {phase,session,incident,gatesVerified,revisionMatches}=input;
 if(phase==="completed")return result("stop","already_completed");
 // At or after intent creation, never release, claim another dossier or buy again.
 if(phase==="intent_uncertain")return result("reconcile_existing_debit","purchase_outcome_uncertain",{reservationRetained:true,readOnlyRecovery:true,requiresOperatorSession:session!=="authenticated"});
 if(phase==="completion_uncertain")return result("read_existing_completion","completion_outcome_uncertain",{reservationRetained:true,readOnlyRecovery:true,requiresOperatorSession:session!=="authenticated"});
 if(["debit_verified","documents_verified"].includes(phase))return result("review_existing_documents",incident==="invalid_document"?"document_mismatch":"verified_debit_no_new_purchase",{reservationRetained:true,readOnlyRecovery:true,requiresOperatorSession:session!=="authenticated"});
 if(phase==="idle"){
  if(!gatesVerified||!revisionMatches)return result("stop","gate_unverified");
  if(session!=="authenticated")return result("operator_login_required","session_unverified",{requiresOperatorSession:true});
  return result("idle_preview","no_reservation");
 }
 // Before an intent, losing the session or observing a change requires
 // rechecking the server-side reservation and operator review, never blind retry.
 if(!gatesVerified||!revisionMatches)return result("review_safe_release","gate_or_revision_changed",{reservationRetained:true});
 if(session!=="authenticated")return result("operator_login_required","session_unverified",{reservationRetained:true,requiresOperatorSession:true});
 if(incident!=="none")return result("review_safe_release","pre_intent_interruption",{reservationRetained:true});
 return result("preview_next_step","pre_intent_preview_only",{reservationRetained:true});
}
