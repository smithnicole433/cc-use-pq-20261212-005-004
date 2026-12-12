export function el(tag,attrs,...content) {
  const node=document.createElement(tag);
  for(const [name,value] of Object.entries(attrs)) {
    if(value!==false&&value!==undefined) node.setAttribute(name,value===true?'':String(value));
  }
  node.append(...content);
  return node;
}

export const p=(value,attrs={})=>el('p',attrs,value);
export const h=(level,value,attrs={})=>el('h'+level,attrs,value);
export const card=(...values)=>el('section',{class:'card'},...values);
export const bar=(...values)=>el('div',{class:'actions'},...values);
export const list=(items)=>el('ul',{class:'rows'},...items.map(values=>el('li',{},...values)));
export const money=(value)=>new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY'}).format(value/100);
export const field=(label,control)=>el('label',{},label,control);
export const input=(name,attrs={})=>el('input',{name,required:true,...attrs});
export const select=(name,options)=>el('select',{name},...options.map(({id,title})=>el('option',{value:id},title)));

export function button(label,fn,attrs={}) {
  const node=el('button',{type:'button',...attrs},label);
  node.addEventListener('click',fn);
  return node;
}

export function form(fn,caption,marker,...controls) {
  const submit=el('button',{type:'submit',[marker]:true},caption);
  const node=el('form',{},...controls,bar(submit));
  node.addEventListener('submit',async event=>{
    event.preventDefault();
    submit.disabled=true;
    try {await fn(Object.fromEntries(new FormData(node)));}
    finally {submit.disabled=false;}
  });
  return node;
}
