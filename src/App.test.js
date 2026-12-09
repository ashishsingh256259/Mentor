import { render, screen, act } from '@testing-library/react';
import App from './App';
import { auth } from './firebase';
import { onAuthStateChanged } from 'firebase/auth';

jest.mock('./firebase',()=>({auth:{currentUser:null}}));
jest.mock('firebase/auth',()=>({
 GoogleAuthProvider:jest.fn(), signInWithPopup:jest.fn(), createUserWithEmailAndPassword:jest.fn(), signInWithEmailAndPassword:jest.fn(), sendEmailVerification:jest.fn(),onAuthStateChanged:jest.fn(),signOut:jest.fn(),updateProfile:jest.fn(),sendPasswordResetEmail:jest.fn()
}));
jest.mock('react-router-dom',()=>({useNavigate:()=>jest.fn(),Routes:({children})=>children,Route:({element})=>element}),{virtual:true});
let observer;
beforeEach(()=>{localStorage.clear();auth.currentUser=null;onAuthStateChanged.mockImplementation((_auth,cb)=>{observer=cb;return ()=>{};});});
test('signed-out users see genuine login, not a stale industry session',async()=>{
 localStorage.setItem('forge_industry_jwt','fake');localStorage.setItem('forge_industry_profile',JSON.stringify({contactEmail:'other@example.test'}));
 render(<App/>);await act(async()=>observer(null));
 expect(screen.getByText(/Welcome back to your career path/)).toBeInTheDocument();
 expect(screen.queryByText(/Verifying Session/)).not.toBeInTheDocument();
});
test('unverified user cannot load a cached dashboard',async()=>{
 const account={uid:'a',email:'a@example.test',emailVerified:false};auth.currentUser=account;
 localStorage.setItem('forge_profile_v2:a',JSON.stringify({profile:{email:account.email,targetRole:{id:'ai-engineer'}},pending:{}}));
 render(<App/>);await act(async()=>observer(account));
 expect(screen.getByText(/Welcome back to your career path/)).toBeInTheDocument();
});
