import {test} from 'node:test'
import assert from 'node:assert/strict'
import {inappropriateName,moderationReason} from './name-policy.mjs'
test('blocks explicit abuse and simple disguises',()=>{
  for(const s of ['f_u_c_k_you','FUCK-OFF-22','white_power','n4z1','kill.your.self','n1gg3r'])
    assert.equal(inappropriateName(s),true,s)
})
test('ordinary names and partial matches are allowed',()=>{
  for(const s of ['Scunthorpe','EssexExplorer','Dickinson','hellraiser','Sussex','Classical','night_owl','yuyh','BassHunter','Middlesex','Cassandra','Ｆｕｃｋ','xB1tchx'])
    assert.equal(inappropriateName(s),false,s)
})

test('text distinguishes swearing from threats, hate and sexual solicitation',()=>{
  for(const s of ['That was fucking amazing','Scunthorpe','Great shit!','The killer view'])assert.equal(moderationReason(s),'')
  for(const s of ['kill yоur self','k1ll all jews','send me nudes','I’ll stab you','n.i.g.g.3.r'])assert.ok(moderationReason(s),s)
})
