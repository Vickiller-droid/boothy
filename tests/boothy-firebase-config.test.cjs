const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
test('connected installer gate rejects mismatched projects, packages, OAuth and APK signers',()=>{
const code=`import importlib.util, copy
s=importlib.util.spec_from_file_location('config','scripts/verify-boothy-firebase.py')
m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
fingerprint='ab'*20
client={'client_info':{'mobilesdk_app_id':'fixture','android_client_info':{'package_name':'dev.boothy.app'}},'api_key':[{'current_key':'fixture'}],'oauth_client':[{'client_type':3,'client_id':'fixture'},{'client_type':1,'client_id':'fixture','android_info':{'package_name':'dev.boothy.app','certificate_hash':fingerprint}}]}
config={'project_info':{'project_id':'boothy-513507'},'client':[client]}
cert='Signer #1 certificate SHA-1 digest: '+fingerprint
m.verify(config, cert)
invalid=[]
c=copy.deepcopy(config);c['project_info']['project_id']='wrong';invalid.append((c,cert))
c=copy.deepcopy(config);c['client'][0]['client_info']['android_client_info']['package_name']='wrong';invalid.append((c,cert))
c=copy.deepcopy(config);c['client'][0]['oauth_client']=[];invalid.append((c,cert))
c=copy.deepcopy(config);c['client'][0]['api_key']=[];invalid.append((c,cert))
invalid.extend([(config,''),(config,cert+'\\n'+cert),(config,'Signer #1 certificate SHA-1 digest: '+'cd'*20)])
for c,t in invalid:
 try:m.verify(c,t)
 except ValueError:pass
 else:raise AssertionError('accepted invalid config')
`;
const r=spawnSync('python3',['-c',code],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);
});
