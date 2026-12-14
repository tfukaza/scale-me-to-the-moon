<script lang="ts">
 let {paths}: {paths:readonly (readonly [string,string,string])[]}=$props();
 let hops=$state(1);
</script>
<figure>
 <svg viewBox="0 0 320 134" role="img" aria-label={paths.map(([a,b,c])=>hops===1?a+' knows '+b:a+' knows '+b+' who knows '+c).join('. ')}>
  {#each paths as path,i}
   {@const y=134*(i+0.5)/paths.length}
   <line x1="45" y1="67" x2="160" y2={y}/>
   <line class:dim={hops===1} x1="160" y1={y} x2="275" y2="67"/>
   <g transform={'translate(160,'+y+')'}><rect/><text>{path[1]}</text></g>
  {/each}
  <g transform="translate(45,67)"><rect/><text>{paths[0][0]}</text></g>
  <g transform="translate(275,67)" class:dim={hops===1}><rect/><text>{paths[0][2]}</text></g>
 </svg>
 <figcaption>
 {#each [1,2] as n}
 <button class="secondary" aria-pressed={hops===n} onclick={()=>hops=n}>{n===1?'One hop':'Two hops'}</button>
 {/each}
 </figcaption>
</figure>
<style>
 figure{margin:0 auto;text-align:center}
 svg{width:min(100%,440px);color:#efb953}
 line,rect{stroke:currentColor;stroke-width:2}
 rect{x:-35px;y:-20px;width:70px;height:40px;fill:#15232e}
 text{fill:#fff;text-anchor:middle;dominant-baseline:central;font-size:16px}
 .dim{opacity:.35}
 figcaption{display:flex;justify-content:center;gap:10px}
 button[aria-pressed=true]{color:#efb953;border-color:currentColor}
</style>
