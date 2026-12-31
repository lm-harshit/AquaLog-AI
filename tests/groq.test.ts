import {it,expect,vi,afterEach} from 'vitest'
import {maintenanceProfile} from '../shared/intelligence'
import {contributors} from '../backend/risk'
import {defaults} from '../shared/domain'
import {z} from 'zod'
import {readFileSync} from 'node:fs'
import {config,root} from '../backend/config'
import {availability,client,groq,structured,safeText,parts,cached,verifyModels,usage} from '../backend/provider'
import {classify,comparePhotos,validateWav,matchPlace,extractVoice} from '../backend/evidence'
import {toolsFor,answer} from '../backend/assistant'
import {wav} from '../frontend/src/Voice'
import type {User} from '../shared/domain'
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals()})
const fixture=async(value:unknown)=>JSON.stringify(value)
const image=Buffer.from('image')
const user={role:'STUDENT',_id:'abc'} as User
const suggestion={relevantImage:true,category:'Drain blockage',suggestedTitle:'Blocked drain',severity:'High',description:'Plastic around grate',recommendedActions:['obstruction'],visibleObservations:['Plastic'],uncertainties:[],humanReviewRequired:true}
it('loads root configuration, defaults and Git exclusions without credentials',()=>{
expect(config.AI_PROVIDER).toBe('groq')
expect(config.GROQ_TEXT_MODEL).toBe('openai/gpt-oss-120b')
expect(readFileSync(root+'/.gitignore','utf8').split(/\r?\n/)).toContain('.env')
expect(availability().configured).toBe(false)
expect(()=>client()).toThrow('not configured')
})
it('binds SDK to Groq, handles availability, avoids sending private strings and counts tokens',async()=>{
vi.stubEnv('GROQ_API_KEY','fixture')
const sdk=client()
expect(sdk.baseURL).toBe('https://api.groq.com')
expect(sdk.maxRetries).toBe(1)
expect(safeText('alice@example.test password: confidential +91 9999999999 gsk_fixture')).not.toMatch(/alice|confidential|99999|fixture/)
vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(Response.json({data:[config.GROQ_TEXT_MODEL,config.GROQ_VISION_MODEL,config.GROQ_SPEECH_MODEL].map(id=>({id}))})).mockResolvedValueOnce(Response.json({choices:[{message:{content:'{"ok":true}'}}],usage:{total_tokens:41}})))
expect((await verifyModels()).state).toBe('Connected')
expect(await structured(z.object({ok:z.boolean()}),'fixture')).toEqual({ok:true})
expect(usage[config.GROQ_TEXT_MODEL].tokens).toBe(41)
})
it.each([[401,503],[429,429],[500,503]])('sanitizes provider HTTP %i failures',async(status,expected)=>{
vi.stubEnv('GROQ_API_KEY','fixture')
vi.stubGlobal('fetch',vi.fn(async()=>Response.json({error:{message:'private fixture'}},{status,headers:{'x-should-retry':'false'}})))
const error=await structured(z.object({}), 'fixture').catch(e=>e)
expect(error.status).toBe(expected)
expect(error.message).not.toContain('private fixture')
})
it('handles network failure, cancellation and invalid structured output',async()=>{
const schema=z.object({verified:z.boolean()})
await expect(structured(schema,'test',[],{generate:async()=>{throw Error('network')}})).rejects.toMatchObject({status:503})
await expect(structured(schema,'test',[],{generate:async()=>{throw Error()}},AbortSignal.abort())).rejects.toMatchObject({status:408})
await expect(structured(schema,'test',[],{generate:async()=>'{}'})).rejects.toMatchObject({status:502})
})
it('classifies an editable suggestion and suppresses unrelated classification',async()=>{
const model=vi.spyOn(groq,'generate').mockResolvedValueOnce(await fixture(suggestion)).mockResolvedValueOnce(await fixture({...suggestion,relevantImage:false}))
expect(await classify([image])).toMatchObject({suggestedTitle:'Blocked drain',severity:'High'})
expect(await classify([image])).toMatchObject({relevantImage:false,category:'Other',description:'',suggestedTitle:''})
model.mockResolvedValue(await fixture({...suggestion,description:'95% confidence'}))
await expect(classify([image])).rejects.toThrow('Unverified')
})
it('sends a labeled pair together and prevents an approval for incomparable locations',async()=>{
const content=parts('compare',[image,image],true)
expect(content).toMatchObject([{type:'text'},{text:'BEFORE'},{type:'image_url'},{text:'AFTER'},{type:'image_url'}])
expect(JSON.stringify(content)).not.toContain('localhost')
const fn=vi.spyOn(groq,'generate').mockResolvedValue(await fixture({imagesComparable:false,sameLocationAssessment:'Unknown',beforeObservations:[],afterObservations:[],visibleImprovements:[],remainingIssues:[],workAssessment:'Different or incomparable locations',recommendedDecision:'Recommend approval',reasoningSummary:'Different views',uncertainties:[]}))
expect((await comparePhotos(image,image)).recommendedDecision).toBe('Request better evidence')
expect(fn).toHaveBeenCalledTimes(1)
})
it('validates the recording format and maps only known spoken locations',async()=>{
const data=Buffer.from(await wav(new Float32Array(16000)).arrayBuffer())
expect(()=>validateWav(data)).not.toThrow()
expect(()=>validateWav(Buffer.alloc(4000))).toThrow()
expect(()=>validateWav(Buffer.alloc(1920046))).toThrow()
vi.spyOn(groq,'generate').mockResolvedValue(await fixture({...suggestion,location:'Boys Hostel'}))
const v=await extractVoice('Boys hostel ke paas drain block ho gaya hai')
expect(matchPlace(v.location,[{code:'D-1',name:'Drain',zone:'Boys hostel'}])).toEqual(['D-1'])
expect(matchPlace('Unknown',[])).toEqual([])
expect(v).not.toHaveProperty('coordinates')
})
it('restricts tool names by authenticated role',async()=>{
expect(toolsFor(user).map(t=>t.function.name)).not.toContain('getAssignedTasks')
expect(toolsFor({...user,role:'ADMIN'}).map(t=>t.function.name)).toContain('getMaintenancePerformance')
expect(await answer(user,'Show assigned tasks')).toContain('unavailable for this role')
})
it('prevents overlapping and repeated unchanged calls',async()=>{
const task=vi.fn(async()=>1)
const pending=cached('unique',task)
await expect(cached('unique',task)).rejects.toMatchObject({status:409})
await pending;expect(await cached('unique',task)).toBe(1);expect(task).toHaveBeenCalledTimes(1)
})
it('keeps risk contributions tied to included weights and excludes missing rain',()=>{
 const factors={history:0.4,active:1,rain:null,overdue:0,recurrence:1/3}
 const rows=contributors({factors,group:'High',score:50,at:''},defaults.weights)
 expect(rows[0].key).toBe('active')
 expect(rows.find(f=>f.key==='rain')?.points).toBe(0)
 expect(rows.reduce((n,f)=>n+f.points,0)).toBeCloseTo(50)
})
it('distinguishes the seven equipment and response profiles',()=>{
 const cases=['Plastic waste accumulation','Drain blockage','Stagnant water','Structural damage','Vegetation obstruction','Overflow','Sewage leakage'].map(maintenanceProfile)
 expect(new Set(cases.map(c=>c.action)).size).toBe(7)
 expect(new Set(cases.map(c=>c.equipment)).size).toBe(7)
 expect(cases[6].escalation).toMatch(/sanitation/)
})

