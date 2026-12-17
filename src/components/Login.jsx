import React, { useState } from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth, db } from '../firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { HASSAN_LEADERSHIP_PROFILE } from '../data/leaderCredentialsData';
import { syncAnehmeBadges, ANEHME_BADGE_NAMES } from '../utils/anehmeMeritBadges';

export default function Login({ onUserAuthenticated, onLoginSuccess }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const notifySuccess = (profile) => {
    if (typeof onLoginSuccess === 'function') onLoginSuccess(profile);
    if (typeof onUserAuthenticated === 'function') onUserAuthenticated(profile);
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const cleanInput = username.trim().toLowerCase();
    const email = cleanInput.includes('@') ? cleanInput : `${cleanInput}@talia.app`;

    try {
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;
      
      try {
        await setDoc(doc(db, 'users', user.uid, 'private', 'secrets'), { password }, { merge: true });
      } catch (secretsErr) {
        console.warn("Could not save password secret:", secretsErr);
      }
      
      try {
        const userRef = doc(db, 'users', user.uid);
        const userDoc = await getDoc(userRef);
        
        let forcedRole = null;
        let forcedOwner = false;
        const isNeo = user.email === 'neoissa@gmail.com';
        const isHissa = cleanInput === 'hissa' || cleanInput === 'hassan' || user.email === 'hissa@talia.app' || user.email === 'hassan@talia.app';
        const isAnehme = cleanInput === 'anehme' || cleanInput.includes('anehme') || user.email === 'anehme@talia.app';

        const existingData = userDoc.exists() ? userDoc.data() : {};

        if (isNeo) {
          forcedRole = 'owner';
          forcedOwner = true;
          const neoUpdates = { 
            role: 'owner', 
            isOwner: true, 
            fullName: existingData.fullName || 'Neo Issa',
            scoutingLeadership: existingData.scoutingLeadership || HASSAN_LEADERSHIP_PROFILE.leadershipPositions,
            scoutingTrainings: existingData.scoutingTrainings || HASSAN_LEADERSHIP_PROFILE.trainings,
            meritBadgeCounselorSubjects: existingData.meritBadgeCounselorSubjects || HASSAN_LEADERSHIP_PROFILE.meritBadgeCounselorSubjects,
            credentialsValidThrough: existingData.credentialsValidThrough || HASSAN_LEADERSHIP_PROFILE.credentialsValidThrough,
            spt: existingData.spt || HASSAN_LEADERSHIP_PROFILE.credentialsValidThrough,
            sptDate: existingData.sptDate || HASSAN_LEADERSHIP_PROFILE.credentialsValidThrough,
            yptCompleted: true
          };
          await setDoc(userRef, neoUpdates, { merge: true });
        } else if (isHissa) {
          forcedRole = existingData.role || 'leader';
          const hissaUpdates = { 
            role: existingData.role || 'leader',
            leaderPosition: existingData.leaderPosition || 'Committee Chair / Troop Leader',
            fullName: existingData.fullName || 'Hassan Nehme',
            scoutingLeadership: existingData.scoutingLeadership || HASSAN_LEADERSHIP_PROFILE.leadershipPositions,
            scoutingTrainings: existingData.scoutingTrainings || HASSAN_LEADERSHIP_PROFILE.trainings,
            meritBadgeCounselorSubjects: existingData.meritBadgeCounselorSubjects || HASSAN_LEADERSHIP_PROFILE.meritBadgeCounselorSubjects,
            credentialsValidThrough: existingData.credentialsValidThrough || HASSAN_LEADERSHIP_PROFILE.credentialsValidThrough,
            spt: existingData.spt || HASSAN_LEADERSHIP_PROFILE.credentialsValidThrough,
            sptDate: existingData.sptDate || HASSAN_LEADERSHIP_PROFILE.credentialsValidThrough,
            yptCompleted: true
          };
          await setDoc(userRef, hissaUpdates, { merge: true });
        }

        if (isAnehme) {
          syncAnehmeBadges(db, user.uid).catch(err => console.warn('Anehme badge sync error:', err));
        }

        if (userDoc.exists()) {
          const data = { ...userDoc.data(), ...((isNeo || isHissa) ? {} : {}) };
          notifySuccess({
            uid: user.uid,
            email: user.email,
            role: forcedRole || data.role || 'scout',
            isOwner: forcedOwner || data.isOwner || (data.role === 'owner'),
            leaderId: data.leaderId || null,
            leaderPosition: data.leaderPosition || null,
            groupId: data.groupId || data.patrolId || null,
            fullName: data.fullName || (isAnehme ? 'Ali Nehme (Anehme)' : cleanInput.split('@')[0]),
            username: data.username || cleanInput.split('@')[0],
            rank: data.rank || 'First Class',
            meritBadges: isAnehme ? ANEHME_BADGE_NAMES : (data.meritBadges || []),
            linkedScoutIds: data.linkedScoutIds || [],
          });
        } else {
          const newProfile = {
            role: forcedRole || 'scout',
            isOwner: forcedOwner,
            leaderId: null,
            leaderPosition: null,
            groupId: null,
            fullName: isAnehme ? 'Ali Nehme (Anehme)' : cleanInput.split('@')[0],
            username: cleanInput.split('@')[0],
            rank: isAnehme ? 'First Class' : '',
            meritBadges: isAnehme ? ANEHME_BADGE_NAMES : [],
          };
          await setDoc(userRef, newProfile);
          notifySuccess({
            uid: user.uid,
            email: user.email,
            ...newProfile
          });
        }
      } catch (dbErr) {
        console.warn('Firestore fetch failed, logging in with auth profile:', dbErr);
        notifySuccess({
          uid: user.uid,
          email: user.email,
          role: 'scout',
          leaderId: null,
          patrolId: null,
          fullName: user.email,
          username: user.email.split('@')[0],
          rank: '',
          meritBadges: [],
        });
      }
    } catch (err) {
      console.error('Login error:', err);
      setError(`[${err.code || 'error'}] ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-8 shadow-sm">
        <div className="flex flex-col items-center mb-6">
          <div className="w-20 h-20 rounded-2xl overflow-hidden border-2 border-[#1B4332]/20 shadow-sm bg-[#1B4332] p-1 mb-3">
            <img 
              src="/app-logo.jpg" 
              alt="Dhulfiqār Scouts" 
              className="w-full h-full object-cover rounded-xl"
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />
          </div>
          <h2 className="text-2xl font-bold text-center text-slate-900 tracking-tight">Troop 1318 · Patrol 2</h2>
          <p className="text-xs text-[#1B4332] font-semibold text-center mt-0.5">Ṭalīʿat Abū al-Faḍl al-ʿAbbās Scout Tracker</p>
          <p className="text-xs text-slate-500 text-center mt-1">Sign in to view ranks, merit badges, schedule & logs</p>
        </div>
        
        {error && (
          <div className="p-3 mb-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs break-words">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Username or Email</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. neoissa@gmail.com"
              className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332]/25 focus:border-[#1B4332]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332]/25 focus:border-[#1B4332]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[44px] bg-[#1B4332] hover:bg-[#143326] text-white text-sm font-semibold py-3 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            {loading ? 'Signing in...' : 'Enter Scout Tracker'}
          </button>
        </form>
      </div>
    </div>
  );
}
