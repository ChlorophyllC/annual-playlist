// All three players have one complete library followed by a paginated track list.
(() => {
  const variants=['Classic','Desktop','Pocket'].map((label,i)=>({
    id:'0'+(i+1),label,player:label.toLowerCase(),cover:'flow',motion:true,palette:'blue'
  }));
  ThemeRegistry.register({
    id:'playback',name:'Playback',caption:'互动音乐收藏',kicker:'PLAYBACK',frontCaptions:true,
    families:[{id:'flow',label:'Cover Flow',variants}],
    palettes:[
      ['blue','冰蓝','#78b6da'],['silver','银白','#d0d2d1'],['green','薄荷绿','#99c694'],
      ['pink','玫瑰粉','#dc83a5'],['black','石墨黑','#323439']
    ].map(([id,name,bg])=>({id,name,bg,panel:bg,face:bg,line:'#5395ec',ink:'#fff',accent:'#338ddd'})),
    pages(state,total) {
      const {ratio}=state;
      const {columns,rows}=PlaybackFlow.layout(ratio,total);
      const pages=[{issue:'front',label:'资料库',start:0,count:total,columns,rows,continuous:true}];
      const pocket=state.flowPages==='pocket';
      const perSheet=pocket ? 4 : {portrait:10,square:8,wide:6}[ratio];
      const size=pocket && ratio==='wide' ? perSheet*2 : perSheet;
      for(let start=0;start<total;start+=size){
        const count=Math.min(total-start,size);
        pages.push({issue:'sheet',label:'第 '+(start+1)+'–'+(start+count)+' 名',start,count,columns:1,rows:perSheet,continuous:true});
      }
      return pages;
    },
    compose:PlaybackSkin.compose
  });
})();
