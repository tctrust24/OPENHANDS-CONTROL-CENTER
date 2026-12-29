// Structural gate only; verified records must come from independent evidence.
export const required = ["backend","frontend","schema","configuration","secretContinuity","rollbackRehearsal"];
export const assess = (records,required)=>{const missing=[],invalid=[];for(const k of required){const rows=records.filter(r=>r.kind===k);if(!rows.length){missing.push(k);continue}if(rows.length!==1||rows[0].verified!==true||typeof rows[0].reference!=="string"||!rows[0].reference.trim()||rows[0].containsSecrets!==false)invalid.push(k)}return {ready:!missing.length&&!invalid.length,missing,invalid}};
