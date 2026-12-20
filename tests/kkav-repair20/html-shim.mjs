// Test-only HTML bridge: implements only the selectors this plugin uses. Never executes scripts.
export function parseHTML(source) {
  const unescape = s => s.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'");
  class Node {
    constructor(tag, attrs, parent, start) { this.tag=tag; this.a=attrs; this.p=parent; this.nodes=[];this.start=start;this.end=start;this.parts=[]; }
    attr(k){return this.a[k]??null;}
    html(){return source.slice(this.start,this.end);}
    ownText(){return unescape(this.parts.join(' ')).replace(/\s+/g,' ').trim();}
    text(){return unescape(this.html().replace(/<script\b[\s\S]*?<\/script>/gi,'').replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();}
    matches(sel){
      const at=sel.match(/\[([\w-]+)(?:="([^"]*)")?\]/);if(at&&(!(at[1] in this.a)||(at[2]!==undefined&&this.a[at[1]]!==at[2])))return false;
      sel=sel.replace(/\[[^\]]*\]/g,'');
      const id=sel.match(/#([\w-]+)/);if(id&&this.a.id!==id[1])return false;
      const cls=[...sel.matchAll(/\.([\w-]+)/g)].map(m=>m[1]);if(cls.some(x=>!(this.a.class||'').split(/\s+/).includes(x)))return false;
      const tag=sel.match(/^[\w-]+/);return !tag||this.tag===tag[0];
    }
    select(sel){
      const selectors=sel.split(',').map(x=>x.trim().split(/\s+/));const out=[];
      function walk(n){for(const c of n.nodes){if(selectors.some(seq=>{if(!c.matches(seq[seq.length-1]))return false;let p=c.p;for(let i=seq.length-2;i>=0;i--){while(p&&!p.matches(seq[i]))p=p.p;if(!p)return false;p=p.p;}return true;}))out.push(c);walk(c);}}
      walk(this);return out;
    }
    first(s){return this.select(s)[0]||null;}
  }
  const root=new Node('#document',{},null,0);root.end=source.length;let stack=[root];
  const re=/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>|<\/?[a-z][^>]*>|[^<]+|</gi;let m;
  while((m=re.exec(source))){const raw=m[0],p=stack[stack.length-1];if(raw.startsWith('<!--'))continue;
    if(/^<\//.test(raw)){const tag=raw.match(/^<\/([\w-]+)/)[1].toLowerCase();let i=stack.length-1;while(i>0&&stack[i].tag!==tag)i--;if(i){for(let j=stack.length-1;j>=i;j--)stack[j].end=m.index;stack.length=i;}continue;}
    if(/^<[a-z]/i.test(raw)){
      const opening=raw.slice(0,raw.indexOf('>')+1),tag=opening.match(/^<([\w-]+)/)[1].toLowerCase(),a={};
      const attrs=opening.slice(tag.length+1,-1);const ar=/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;let x;
      while((x=ar.exec(attrs)))a[x[1].toLowerCase()]=unescape(x[2]??x[3]??x[4]??'');
      const n=new Node(tag,a,p,m.index+opening.length);p.nodes.push(n);
      if(tag==='script'){n.end=m.index+raw.toLowerCase().lastIndexOf('</script');n.parts=[n.html()];}
      else if(!/^(meta|link|img|input|br|hr|source|area|wbr|embed)$/.test(tag)&&!opening.endsWith('/>'))stack.push(n);
      continue;
    }
    p.parts.push(raw);
  }
  for(const n of stack)n.end=source.length;
  return root;
}
