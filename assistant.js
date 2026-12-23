// Read-only operating questions. No shell, network calls, model prompts or raw job results.
export function answer(question, queue, remote=null){
  const s=String(question).normalize('NFKC').trim().toLowerCase().replace(/[?।!]+$/u,'').replace(/\s+/g,' ')
  const hi=/[\u0900-\u097f]|\b(kaam|kam|batao|dikhao|kitne|kya|hua|hai|rukawat|kamai|vyapar)\b/u.test(s)
  const say=(english,hindi)=>({lang:hi?'hi':'en',text:hi?hindi:english})
  const rows=queue.list()
  const blocked=rows.filter(j=>['blocked','failed'].includes(j.state))
  if(['status','progress','स्थिति','काम बताओ','kaam batao','kam batao','kitna kam hua','kitna kaam hua','क्या हुआ'].includes(s)){
    const done=rows.filter(j=>j.state==='done').length
    return say('Latest '+rows.length+' local jobs. '+done+' complete, '+blocked.length+' need attention.',
      'पिछले '+rows.length+' स्थानीय कामों में '+done+' पूरे हुए। '+blocked.length+' पर ध्यान देना है।')
  }
  if(['blockers','blocked','rukawat','रुकावट','क्या रुका है','kya ruka hai'].includes(s)){
    const names=blocked.slice(0,5).map(j=>j.id).join(', ')
    return names?say('Review '+names,'इन कामों को जाँचें। '+names):say('No blocked jobs in the latest 50.','पिछले 50 कामों में कोई बाधा दर्ज नहीं है।')
  }
  if(['fleet','devices','pc dikhao','मिशन','mission','मिशन बताओ','mission batao'].includes(s)){
    const okInt=v=>Number.isSafeInteger(v)&&v>=0
    if(!remote||!Number.isFinite(remote.at)||Math.abs(Date.now()-remote.at)>180000
      ||!okInt(remote.completed)||!okInt(remote.total)||!okInt(remote.online)||!okInt(remote.devices)
      ||remote.completed>remote.total||remote.online>remote.devices)
      return say('Live CodeBridge data unavailable.','CodeBridge की ताज़ा जानकारी उपलब्ध नहीं है।')
    return say(remote.completed+' of '+remote.total+' tasks complete. '+remote.online+' of '+remote.devices+' devices online.',
      remote.total+' में से '+remote.completed+' काम पूरे। '+remote.devices+' में से '+remote.online+' डिवाइस ऑनलाइन।')
  }
  if(['business','revenue','licensing','licenses','orders','vyapar','kamai','व्यापार','कमाई','लाइसेंस'].includes(s)){
    const okInt=v=>Number.isSafeInteger(v)&&v>=0
    const b=remote?.business
    if(!remote||!Number.isFinite(remote.at)||Math.abs(Date.now()-remote.at)>180000
      ||!b||typeof b!=='object'||!['ADR-005/ADR-009','read-only'].includes(b.policy)
      ||!okInt(b.activeLicenses)||!okInt(b.paidOrders)||!okInt(b.pendingOrders)||!okInt(b.revenueInr))
      return say('Main Platform business, revenue, and licensing summary unavailable.','Main Platform का बिज़नेस, रेवेन्यू और लाइसेंसिंग सारांश उपलब्ध नहीं है।')
    return say('Main Platform ('+b.policy+'): '+b.activeLicenses+' active licenses, '+b.paidOrders+' paid orders ('+b.pendingOrders+' pending), INR '+b.revenueInr+' revenue.',
      'Main Platform ('+b.policy+'): '+b.activeLicenses+' सक्रिय लाइसेंस, '+b.paidOrders+' पेड ऑर्डर ('+b.pendingOrders+' पेंडिंग), कुल रेवेन्यू INR '+b.revenueInr+'।')
  }
  const id=String(question).trim().match(/^(?:job|काम) ([a-zA-Z0-9_.-]{1,100})$/iu)?.[1]
  if(id){
    const job=queue.get(id)
    if(!job)return say('Unknown job.','यह काम नहीं मिला।')
    return say(id+' is '+job.state+' after '+job.attempt+' attempts.',id+' की स्थिति '+job.state+' है। प्रयास '+job.attempt+'।')
  }
  return say('Try status, blockers, mission, or job followed by its ID.','काम बताओ, रुकावट, मिशन या काम के साथ उसकी ID लिखें।')
}
