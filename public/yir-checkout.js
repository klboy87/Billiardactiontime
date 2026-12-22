/* Year in Review checkout form: checks the email and address, saves the order, then goes to Stripe. */
(function(){var f=document.getElementById('yirForm'),err=document.getElementById('yirErr');
f.addEventListener('submit',function(e){e.preventDefault();var bad=[],els=f.querySelectorAll('[required]');
for(var i=0;i<els.length;i++){var el=els[i],v=el.value.trim(),ok=v!=='';if(ok&&el.type==='email')ok=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);if(ok&&el.id==='zp')ok=/^\d{5}(-\d{4})?$/.test(v);el.setAttribute('aria-invalid',!ok);if(!ok)bad.push(el);}
if(bad.length){err.textContent='Please fill in your email and full address (name, street, city, state and 5-digit ZIP).';err.hidden=false;bad[0].focus();return;}
err.hidden=true;var btn=f.querySelector('button');btn.disabled=true;var data={};new FormData(f).forEach(function(v,k){data[k]=v;});
fetch('/api/yir/order',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Something went wrong');return j;});})
.then(function(j){if(j.url){location.href=j.url;return;}f.hidden=true;err.hidden=false;err.style.color='#1e7b3f';err.textContent='✓ Your copy is reserved. We’ll email '+data.email+' as soon as payments open.';})
.catch(function(x){err.textContent='⚠ '+x.message;err.hidden=false;btn.disabled=false;});});})();
