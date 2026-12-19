import React from "react";
import { 
  Heart, Bookmark, Share2, Eye, User as UserIcon, 
  Clock, Calendar, CheckCircle, Shield, FileText, Tag,
  Globe, Terminal, Cpu, Lock, ChevronRight
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";

export interface WriteupCardProps {
  id: string;
  title: string;
  challengeTitle?: string;
  challengeCategory: string;
  challengeDifficulty: string;
  authorName: string;
  readingTime: number;
  createdAt: string;
  likesCount: number;
  commentsCount?: number;
  viewsCount?: number;
  bookmarksCount?: number;
  solvedCount?: number;
  tags?: string[];
  contentSnippet?: string;
  isDraft?: boolean;
  isPending?: boolean;
  onClick?: () => void;
  onSave?: (e: React.MouseEvent) => void;
  onShare?: (e: React.MouseEvent) => void;
  actions?: React.ReactNode;
  className?: string;
}

const getCategoryIcon = (category?: string) => {
  if (!category) return <Shield size={14} className="text-slate-400" />;
  switch (category.toLowerCase()) {
    case "web":
    case "web exploitation": return <Globe size={14} className="text-emerald-400" />;
    case "crypto":
    case "cryptography": return <Lock size={14} className="text-cyan-400" />;
    case "reverse":
    case "reverse engineering": return <Cpu size={14} className="text-amber-400" />;
    case "pwn":
    case "binary exploitation": return <Terminal size={14} className="text-rose-400" />;
    default: return <Shield size={14} className="text-slate-400" />;
  }
};

const getDifficultyColor = (difficulty?: string) => {
  if (!difficulty) return "text-slate-400 bg-slate-500/10 border-slate-500/20";
  switch (difficulty.toLowerCase()) {
    case "easy": return "text-emerald-500 bg-emerald-500/10 border-emerald-500/20";
    case "medium": return "text-amber-500 bg-amber-500/10 border-amber-500/20";
    case "hard": return "text-orange-500 bg-orange-500/10 border-orange-500/20";
    case "insane": return "text-rose-500 bg-rose-500/10 border-rose-500/20";
    default: return "text-slate-400 bg-slate-500/10 border-slate-500/20";
  }
};

export const WriteupCard: React.FC<WriteupCardProps> = React.memo((props) => {
  const {
    id,
    title,
    challengeTitle,
    challengeCategory,
    challengeDifficulty,
    authorName,
    readingTime,
    createdAt,
    likesCount,
    viewsCount = 0,
    bookmarksCount = 0,
    solvedCount = 0,
    tags = [],
    contentSnippet,
    isDraft,
    isPending,
    onClick,
    onSave,
    onShare,
    actions,
    className = ""
  } = props;

  const router = useRouter();

  // Fallbacks for missing or alternative property names
  const cat = challengeCategory || (props as any).category || "General";
  const diff = challengeDifficulty || (props as any).difficulty || "Easy";
  const rawAuthor = authorName || (props as any).author || (props as any).authorUsername || (props as any).authorName;
  const author = (rawAuthor && rawAuthor.toLowerCase() !== "anonymous") ? rawAuthor : "Admin";
  const readMins = readingTime || (props as any).readTime || 5;
  const targetTitle = challengeTitle || (props as any).target || (props as any).challengeName;

  const handleCardClick = () => {
    if (onClick) {
      onClick();
    } else {
      router.push(`/writeups/${id}`);
    }
  };

  const handleActionClick = (e: React.MouseEvent, action?: (e: React.MouseEvent) => void, actionType?: string) => {
    e.stopPropagation();
    if (action) {
      action(e);
    } else if (actionType === 'share') {
      const url = `${window.location.origin}/writeups/${id}`;
      navigator.clipboard.writeText(url).then(() => {
        toast.success("Link copied to clipboard!");
      });
    }
  };

  const formattedDate = new Date(createdAt || Date.now()).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric"
  });

  return (
    <div 
      onClick={handleCardClick}
      className={`group relative flex flex-col justify-between overflow-hidden rounded-xl border border-white/[0.08] bg-[#0c0c0e]/80 p-5 text-left transition-all duration-300 hover:border-emerald-500/30 hover:bg-[#121216]/90 hover:shadow-[0_0_30px_-5px_rgba(16,185,129,0.1)] cursor-pointer ${className}`}
    >
      {/* Top subtle gradient highlight */}
      <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/20 group-hover:via-emerald-500/50 to-transparent transition-all duration-500" />
      
      {/* Header Info */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1">
            {getCategoryIcon(cat)}
            <span className="text-[11px] font-medium text-slate-300 tracking-wide">
              {cat}
            </span>
          </div>
          <div className={`rounded-full border px-2.5 py-1 text-[11px] font-bold tracking-wide uppercase ${getDifficultyColor(diff)}`}>
            {diff}
          </div>
          {isDraft && (
            <div className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-400 tracking-wide uppercase">
              Draft
            </div>
          )}
          {isPending && (
            <div className="rounded-full border border-purple-500/30 bg-purple-500/10 px-2.5 py-1 text-[11px] font-bold text-purple-400 tracking-wide uppercase">
              Pending
            </div>
          )}
        </div>

        {/* Quick Actions */}
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
          <button 
            onClick={(e) => handleActionClick(e, onSave)}
            className="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-emerald-400 transition-colors"
            title="Bookmark"
          >
            <Bookmark size={16} strokeWidth={1.5} />
          </button>
          <button 
            onClick={(e) => handleActionClick(e, onShare, 'share')}
            className="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-cyan-400 transition-colors"
            title="Share"
          >
            <Share2 size={16} strokeWidth={1.5} />
          </button>
          {actions}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-grow">
        <h3 className="text-lg font-semibold text-slate-100 group-hover:text-emerald-400 transition-colors duration-300 leading-tight mb-2">
          {title}
        </h3>
        
        {targetTitle && (
          <div className="flex items-center gap-1.5 text-sm text-slate-400 mb-3 font-mono">
            <span className="opacity-60">Target:</span>
            <span className="font-semibold text-slate-300">{targetTitle}</span>
          </div>
        )}
        
        {contentSnippet && (
          <p className="text-sm text-slate-500 line-clamp-2 mb-4 leading-relaxed">
            {contentSnippet.replace(/[#*`\-_[\]]/g, "")}
          </p>
        )}
      </div>

      {/* Tags */}
      {tags && tags.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-5">
          {tags.map((tag, i) => (
            <span key={i} className="flex items-center gap-1 text-[10px] text-slate-500 font-mono bg-white/[0.03] border border-white/[0.05] rounded-md px-2 py-1">
              <Tag size={10} className="opacity-50" />
              {tag}
            </span>
          ))}
        </div>
      )}

      {/* Footer Meta */}
      <div className="mt-auto pt-4 border-t border-white/5 flex flex-wrap items-center justify-between gap-y-2 gap-x-4 text-xs text-slate-500">
        
        {/* Author & Date & Read Time */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <div className="h-5 w-5 rounded-full bg-emerald-500/20 flex items-center justify-center">
              <UserIcon size={12} className="text-emerald-500" />
            </div>
            <span className="font-medium text-slate-300">{author}</span>
          </div>
          <span className="h-1 w-1 rounded-full bg-slate-700" />
          <span className="flex items-center gap-1">
            <Calendar size={12} />
            {formattedDate}
          </span>
          <span className="h-1 w-1 rounded-full bg-slate-700" />
          <span className="flex items-center gap-1 font-mono text-[10px]">
            <Clock size={12} />
            {readMins}m
          </span>
        </div>

        {/* Stats */}
        <div className="flex items-center gap-3 font-mono text-[11px]">
          <div className="flex items-center gap-1 group/stat" title="Views">
            <Eye size={14} className="text-slate-600 group-hover/stat:text-slate-300 transition-colors" />
            <span>{viewsCount.toLocaleString()}</span>
          </div>
          <div className="flex items-center gap-1 group/stat" title="Solved Count">
            <CheckCircle size={14} className="text-slate-600 group-hover/stat:text-emerald-500 transition-colors" />
            <span>{solvedCount.toLocaleString()}</span>
          </div>
          <div className="flex items-center gap-1 group/stat" title="Bookmarks">
            <Bookmark size={14} className="text-slate-600 group-hover/stat:text-amber-500 transition-colors" />
            <span>{bookmarksCount.toLocaleString()}</span>
          </div>
          <div className="flex items-center gap-1 group/stat" title="Likes">
            <Heart size={14} className="text-slate-600 group-hover/stat:text-rose-500 transition-colors" />
            <span>{likesCount.toLocaleString()}</span>
          </div>
        </div>
      </div>
    </div>
  );
});
