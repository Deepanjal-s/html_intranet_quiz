const field=id=>document.getElementById(id);
let sections=[];
let db;
function report(e){field('status').textContent=e.message||String(e);}
async function rpc(name,args){
  const {data,error}=await db.rpc(name,args);if(error)throw error;return data;
}
const action=(p_action,p={})=>rpc('studio_teacher_activity',{p_action,p});
function button(text,handler){
  const b=document.createElement('button');b.type='button';b.textContent=text;
  b.onclick=async()=>{b.disabled=true;try{await handler();}catch(e){report(e);}finally{b.disabled=false;}};
  return b;
}
async function updateSections(){
  const quiz=field('quiz').value;
  field('section').replaceChildren();sections=[];
  if(!quiz)return;
  const rows=await rpc('omr_quiz_sections',{p_quiz:quiz});
  if(field('quiz').value!==quiz)return;
  sections=rows;
  for(const [i,s] of rows.entries())field('section').add(new Option([s.academic_year,s.class,s.section].join(' / '),i));
}
async function progress(activity,container){
  const roster=await action('progress',{id:activity.id});
  container.replaceChildren();
  for(const student of roster){
    const line=document.createElement('article');
    const summary=document.createElement('p');
    summary.textContent=student.name+' — '+(student.submitted?'Submitted '+new Date(student.submitted).toLocaleString():'Awaiting submission');
    line.append(summary);container.append(line);
    if(!student.submitted)continue;
    line.append(button('Download project',async()=>{
      const encoded=await action('download',{id:activity.id,student:student.id});
      const blob=new Blob([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))]);
      const a=document.createElement('a');a.href=URL.createObjectURL(blob);
      a.download=activity.title+(activity.studio==='slide'?'.pptx':'.json');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
    }));
    const feedback=document.createElement('textarea');feedback.setAttribute('aria-label','Feedback for '+student.name);
    feedback.value=student.feedback||'';feedback.maxLength=12000;
    const label=document.createElement('label');label.textContent='Allow revisions until ';
    const date=document.createElement('input');date.type='datetime-local';label.append(date);
    if(student.revision_until){const t=new Date(student.revision_until);date.value=new Date(+t-t.getTimezoneOffset()*60000).toISOString().slice(0,16);}
    line.append(feedback,label,button('Save feedback',async()=>{
      await action('feedback',{id:activity.id,student:student.id,submitted:student.submitted,feedback:feedback.value,revision_until:date.value?new Date(date.value).toISOString():null});
      field('status').textContent='Feedback saved.';
    }));
  }
}
async function list(){
  const rows=await action('list');field('activities').replaceChildren();
  for(const activity of rows){
    const panel=document.createElement('section'), roster=document.createElement('div');
    panel.append(button(activity.title+' · '+new Date(activity.deadline).toLocaleString(),()=>progress(activity,roster)),roster);
    field('activities').append(panel);
  }
}
async function initialize(){
  const user=await window.checkAuth();if(!user)return;
  db=window.supabaseClient;
  const {data,error}=await db.from('quizzes').select('id,title').eq('teacher_id',user.id).order('title');
  if(error)throw error;
  for(const q of data)field('quiz').add(new Option(q.title,q.id));
  await updateSections();await list();
}
field('quiz').onchange=()=>updateSections().catch(report);
field('studio').onchange=()=>{field('template').accept=field('studio').value==='slide'?'.pptx':'.html';field('template').value='';};
field('assign').onsubmit=async event=>{
  event.preventDefault();const submit=event.submitter;submit.disabled=true;
  try{
    const s=sections[Number(field('section').value)],file=field('template').files[0];
    if(!s||!file||!file.size||file.size>6*1024*1024)throw Error('Choose a section and a template of up to 6 MB.');
    const template=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(Error('Could not read template.'));reader.readAsDataURL(file);});
    await action('create',{quiz:field('quiz').value,year:s.academic_year,class:s.class,section:s.section,studio:field('studio').value,title:field('title').value,instructions:field('instructions').value,deadline:new Date(field('deadline').value).toISOString(),template});
    field('status').textContent='Activity assigned.';await list();
  }catch(e){report(e);}finally{submit.disabled=false;}
};
initialize().catch(report);
