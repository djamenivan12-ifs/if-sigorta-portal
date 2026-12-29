import {cloud,principal} from "@/lib/auth/getVerifiedUser";
import {scope,decode,views,type Row} from "./records";

const name=(value:string)=>{
  if(!/^[a-z][a-z0-9_]*$/.test(value))throw Error("Unknown field");
  return "v."+value;
};
function project(fields:string) {
  if (fields==="*")return "v.*";
  const columns:string[]=[];
  let level=0,token="";
  for(const ch of fields+","){
    if(ch==="(")level++;
    if(ch===")")level--;
    if(ch===","&&!level){
      const field=token.trim().split(/[:!(]/)[0].trim();
      if(field)columns.push(name(field));
      token="";
    }else token+=ch;
  }
  if(level!==0||!columns.length)throw Error("Invalid projection");
  return columns.join(",");
}

type ErrorInfo={message:string;code?:string};
type Result={data:Row[]|null;count:number|null;error:ErrorInfo|null};
export class Query {
  private table:string;
  private fields="*";
  private head=false;
  private exact=false;
  private filters:string[]=[];
  private params:unknown[]=[];
  private orderBy:string[]=[];
  private offset=0;
  private size=1000;
  constructor(table:string){this.table=table;}
  select(columns:string,options?:{head?:boolean;count?:string}){
    this.fields=columns; this.head=!!options?.head; this.exact=options?.count==="exact";
    if(columns.includes("payment:payments!inner"))this.filters.push("v.payment IS NOT NULL");
    return this;
  }
  private compare(field:string,op:string,value:unknown){
    if(field==="request.assigned_agent_id")this.filters.push("json_extract(v.request,'$.assigned_agent_id')"+op+"?");
    else this.filters.push(name(field)+op+"?");
    this.params.push(typeof value==="boolean"?Number(value):value);
    return this;
  }
  eq(k:string,v:unknown){return this.compare(k,"=",v);}
  or(expression:string) {
    const match=/^assigned_agent_id\.eq\.([a-zA-Z0-9_-]{1,128}),assigned_agent_id\.is\.null$/.exec(expression);
    if(!match)throw Error("Unsupported assignment filter");
    this.filters.push("(v.assigned_agent_id=? OR v.assigned_agent_id IS NULL)");
    this.params.push(match[1]);
    return this;
  }
  lt(k:string,v:unknown){return this.compare(k,"<",v);}
  lte(k:string,v:unknown){return this.compare(k,"<=",v);}
  gte(k:string,v:unknown){return this.compare(k,">=",v);}
  is(k:string,v:null){if(v!==null)throw Error("invalid");this.filters.push(name(k)+" IS NULL");return this;}
  not(k:string,op:string,v:null){if(op!=="is"||v!==null)throw Error("invalid");this.filters.push(name(k)+" IS NOT NULL");return this;}
  in(k:string,v:readonly unknown[]){this.filters.push(name(k)+" IN (SELECT value FROM json_each(?))");this.params.push(JSON.stringify(v));return this;}
  order(k:string,options?:{ascending?:boolean}){this.orderBy.push(name(k)+(options?.ascending===false?" DESC":" ASC"));return this;}
  limit(n:number){if(!Number.isSafeInteger(n)||n<0)throw Error("invalid");this.size=n;return this;}
  range(from:number,to:number){if(!Number.isSafeInteger(from)||from<0)throw Error("invalid");this.offset=from;return this.limit(to-from+1);}
  // The original server pages narrow each different projection at its call site.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async maybeSingle<T=any>():Promise<{data:T|null;error:ErrorInfo|null;count:number|null}> {
    const result=await this.limit(Math.min(this.size,2)).execute();
    return {...result,data:result.data?.length===1?result.data[0] as T:null,
      error:result.data&&result.data.length>1?{message:"Non-unique result"}:result.error};
  }
  then<T=Result,R=never>(ok?:((r:Result)=>T|PromiseLike<T>)|null,fail?:((err:unknown)=>R|PromiseLike<R>)|null){return this.execute().then(ok,fail);}
  private async execute():Promise<Result>{
    try {
      const actor=await principal();
      if(!actor)throw Error("login");
      const bound=scope(this.table,actor);
      const conditions=[bound.sql,...this.filters];
      const from=" FROM ("+views[this.table]+") v WHERE "+conditions.map(c=>"("+c+")").join(" AND ");
      const params=[...bound.params,...this.params];
      const db=cloud().DB;
      let count:number|null=null;
      if(this.head||this.exact){
        const {results}=await db.prepare("SELECT count(*) total"+from).bind(...params).all<Row>();
        count=Number(results[0]?.total??0);
      }
      if(this.head)return {data:null,count,error:null};
      const sql="SELECT "+project(this.fields)+from+
        (this.orderBy.length?" ORDER BY "+this.orderBy.join(","):"")+" LIMIT ? OFFSET ?";
      const {results}=await db.prepare(sql).bind(...params,this.size,this.offset).all<Row>();
      return {data:results.map(decode),count,error:null};
    }catch{
      return {error:{message:"Lecture indisponible pour cette session."},data:null,count:null};
    }
  }
}
